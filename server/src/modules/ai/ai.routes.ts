import { Router } from 'express';
import { z } from 'zod';
import { Order } from '../../models/Order';
import { Product } from '../../models/Product';
import { RawMaterial } from '../../models/RawMaterial';
import { InventoryTransaction } from '../../models/InventoryTransaction';
import { Artisan } from '../../models/Artisan';
import { ArtisanAssignment } from '../../models/ArtisanAssignment';
import { ArtisanAttendance } from '../../models/ArtisanAttendance';
import { Payment } from '../../models/Payment';
import { ProductionBatch } from '../../models/ProductionBatch';
import { Quotation } from '../../models/Quotation';
import { authenticate, requireRole, requireTenant } from '../../middleware/auth';
import { runBusinessChatQuery } from './businessChatEngine';
import { getClusterWorkforceAnalytics } from '../analytics/centralAnalyticsEngine';
import { getTaskRemindersForUser, sendArtisanTaskReminders } from './taskReminderEngine';

const router = Router();

// Controlled AI Business Intelligence Chatbot (Strictly Owner & Super Admin)
router.post(
  '/business-chat',
  authenticate,
  requireRole('owner', 'super_admin'),
  async (req, res, next) => {
    try {
      const schema = z.object({
        question: z.string().min(2),
        granularity: z
          .enum(['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'all', 'custom'])
          .optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        context: z
          .object({
            lastTopic: z.string().optional(),
            lastGranularity: z
              .enum(['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'all', 'custom'])
              .optional(),
          })
          .optional(),
      });
      const body = schema.parse(req.body);

      const requestedOrg =
        (req.headers['x-organization-id'] as string | undefined) ||
        (req.query.organizationId as string | undefined);

      const orgId =
        req.user!.role === 'super_admin'
          ? requestedOrg || null
          : req.user!.organizationId;

      const response = await runBusinessChatQuery({
        question: body.question,
        organizationId: orgId,
        role: req.user!.role as 'owner' | 'super_admin',
        granularity: body.granularity,
        startDate: body.startDate,
        endDate: body.endDate,
        context: body.context,
      });

      res.json(response);
    } catch (err) {
      next(err);
    }
  }
);

// Universal Role-Scoped Chatbot for ALL Authenticated Users (Owner, Super Admin, Manager, Cluster Head, Supervisor, Artisan)
router.post('/chat', authenticate, async (req, res, next) => {
  try {
    const schema = z.object({
      question: z.string().min(1),
      language: z.enum(['en', 'ta']).optional(),
      context: z
        .object({
          lastTopic: z.string().optional(),
          lastGranularity: z
            .enum(['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'all', 'custom'])
            .optional(),
        })
        .optional(),
    });
    const body = schema.parse(req.body);
    const user = req.user!;
    const q = body.question.trim().toLowerCase();
    const lang = body.language || user.languagePreference || 'en';

    // 1. Owner / Super Admin -> Full Controlled Business Intelligence Assistant
    if (user.role === 'owner' || user.role === 'super_admin') {
      const requestedOrg =
        (req.headers['x-organization-id'] as string | undefined) ||
        (req.query.organizationId as string | undefined);
      const orgId = user.role === 'super_admin' ? requestedOrg || null : user.organizationId;
      const bi = await runBusinessChatQuery({
        question: body.question,
        organizationId: orgId,
        role: user.role,
        context: body.context,
      });
      res.json({
        roleScope:
          lang === 'ta'
            ? user.role === 'super_admin'
              ? 'தள நிர்வாகி'
              : 'நிறுவன உரிமையாளர் BI'
            : user.role === 'super_admin'
              ? 'Platform Super Admin'
              : 'Organization Owner BI',
        answer: bi.answer,
        metrics: bi.metrics,
        calculationBasis: bi.calculationBasis,
        context: bi.context,
      });
      return;
    }

    // 2. Manager / Cluster Head / Supervisor -> Strictly Scoped to Authorized Clusters
    if (['manager', 'cluster_head', 'supervisor'].includes(user.role)) {
      if (!user.organizationId) {
        res.status(403).json({ error: 'Organization context required' });
        return;
      }
      const data = await getClusterWorkforceAnalytics(user.organizationId, user, {});
      const { scope, overview, artisans, pendingWorkMonitoring } = data;
      const scopeLabel = `Cluster Scope: ${scope.allowedClusters.join(', ')}`;

      let answer = '';
      let metrics: { label: string; value: string }[] = [];
      let remindersPayload: any[] = [];
      let canSendReminders = false;

      if (/\b(remind|reminder|followup|follow-up|nudge|notify|task|due)\b/.test(q) || q.includes('நினைவூ')) {
        const rem = await getTaskRemindersForUser(user, lang);
        remindersPayload = rem.reminders.slice(0, 5);
        canSendReminders = rem.summary.overdue + rem.summary.dueSoon + rem.summary.rework > 0;
        answer =
          rem.reminders.length > 0
            ? lang === 'ta'
              ? `${scope.allowedClusters.join(', ')} தொகுப்பு நினைவூட்டல்கள்: ${rem.summary.overdue} காலதாமதம், ${rem.summary.dueSoon} கெடு நெருங்கும் பணிகள், ${rem.summary.awaitingVerification} சரிபார்ப்புக்கு காத்திருக்கும் பணிகள்.`
              : `Task Reminder Summary for ${scope.allowedClusters.join(', ')}: ${rem.summary.overdue} overdue batch(es), ${rem.summary.dueSoon} due soon, ${rem.summary.awaitingVerification} awaiting verification, and ${rem.summary.rework} requiring rework. Top priority: ${rem.reminders[0].title} — ${rem.reminders[0].message}`
            : lang === 'ta'
              ? `${scope.allowedClusters.join(', ')} பகுதியில் அனைத்து பணிகளும் சரியான நேரத்தில் உள்ளன.`
              : `All batches in ${scope.allowedClusters.join(', ')} are on track with no urgent reminders.`;
        metrics = [
          { label: lang === 'ta' ? 'மொத்த எச்சரிக்கைகள்' : 'Total Alerts', value: String(rem.summary.total) },
          { label: lang === 'ta' ? 'காலதாமதம்' : 'Overdue', value: String(rem.summary.overdue) },
          { label: lang === 'ta' ? 'கெடு நெருங்குகிறது' : 'Due Soon', value: String(rem.summary.dueSoon) },
          { label: lang === 'ta' ? 'சரிபார்க்க' : 'To Verify', value: String(rem.summary.awaitingVerification) },
        ];
      } else if (
        /\b(delay|delayed|overdue|pending|verify|verification|rework|work)\b/.test(q) ||
        q.includes('தாமத') ||
        q.includes('நிலுவை') ||
        q.includes('பணி') ||
        q.includes('சரிபார்')
      ) {
        const s = pendingWorkMonitoring.summary;
        answer =
          lang === 'ta'
            ? `${scope.allowedClusters.join(', ')} பகுதியில் ${overview.pendingWork.toLocaleString('en-IN')} அலகுகள் நிலுவையிலும், ${overview.delayedWork.toLocaleString('en-IN')} அலகுகள் தாமதத்திலும் உள்ளன (${s.delayed} தாமத தொகுதிகள், ${s.awaitingVerification} சரிபார்ப்பு காத்திருப்பு, ${s.reworkRequired} மீள்வேலை).`
            : `In ${scope.allowedClusters.join(', ')}, there are ${overview.pendingWork.toLocaleString('en-IN')} pending units and ${overview.delayedWork.toLocaleString('en-IN')} delayed units across ${s.delayed} delayed batch(es), ${s.awaitingVerification} awaiting verification, and ${s.reworkRequired} requiring rework.`;
        metrics = [
          { label: lang === 'ta' ? 'நிலுவை அலகுகள்' : 'Pending Units', value: overview.pendingWork.toLocaleString('en-IN') },
          { label: lang === 'ta' ? 'தாமத அலகுகள்' : 'Delayed Units', value: overview.delayedWork.toLocaleString('en-IN') },
          { label: lang === 'ta' ? 'சரிபார்ப்பு' : 'Awaiting Verify', value: String(s.awaitingVerification) },
          { label: lang === 'ta' ? 'மீள்வேலை' : 'Rework', value: String(s.reworkRequired) },
        ];
      } else if (/\b(low|productivity|efficiency|bottleneck|working|currently|attention|weak|improve)\b/.test(q)) {
        const workingCount = artisans.filter((a) => a.isActive).length;
        const flagged = artisans.filter(
          (a) => a.delayedWork > 0 || a.efficiencyScore < 82 || a.onTimeScore < 85
        );
        const notes = artisans.slice(0, 5).map((a) => {
          if (a.qualityScore >= 88 && a.delayedWork > 0) {
            return `${a.name}: high quality (${a.qualityScore}%) but delayed (${a.delayedWork} pending/overdue units)`;
          }
          if (a.efficiencyScore < 82) {
            return `${a.name}: lower efficiency (${a.efficiencyScore}/100, pending ${a.pendingWork} units)`;
          }
          return `${a.name}: consistent (${a.overallRating}/100)`;
        });
        answer = `${workingCount} of ${overview.totalArtisans} artisans are currently active in ${scope.allowedClusters.join(', ')}. ${flagged.length > 0 ? `Attention needed for ${flagged.length} artisan(s): ${notes.join('; ')}.` : `All active artisans are performing consistently (${notes.join('; ')}).`}`;
        metrics = [
          { label: 'Active Artisans', value: `${workingCount}/${overview.totalArtisans}` },
          { label: 'Needs Attention', value: String(flagged.length) },
          { label: 'Delayed Units', value: overview.delayedWork.toLocaleString('en-IN') },
          { label: 'Avg Rating', value: `${overview.averageArtisanRating}/100` },
        ];
      } else if (
        /\b(artisan|rating|top|perform|score)\b/.test(q) ||
        q.includes('கைவினைஞர்') ||
        q.includes('சிறந்த') ||
        q.includes('மதிப்பீ')
      ) {
        const top = artisans.slice(0, 3);
        answer = top.length
          ? lang === 'ta'
            ? `${scope.allowedClusters.join(', ')} சிறந்த கைவினைஞர்கள்: ${top.map((a) => `${a.name} (${a.overallRating}/100, நிலுவை ${a.pendingWork})`).join('; ')}. தொகுப்பு சராசரி மதிப்பீடு: ${overview.averageArtisanRating}/100.`
            : `Top artisans in ${scope.allowedClusters.join(', ')}: ${top.map((a) => `${a.name} (${a.overallRating}/100, pending ${a.pendingWork})`).join('; ')}. Cluster average rating is ${overview.averageArtisanRating}/100.`
          : lang === 'ta'
            ? 'உங்கள் தொகுப்பில் கைவினைஞர்கள் இல்லை.'
            : 'No artisans found in your assigned cluster scope.';
        metrics = top.map((a) => ({
          label: a.name,
          value: `${a.overallRating}/100`,
        }));
      } else if (/\b(quality|pass|reject)\b/.test(q) || q.includes('தர') || q.includes('தேர்ச்சி')) {
        answer =
          lang === 'ta'
            ? `${scope.allowedClusters.join(', ')} பகுதியில் ${overview.totalArtisans} கைவினைஞர்களின் தர தேர்ச்சி விகிதம் ${overview.qualityPassRate}% ஆகும்.`
            : `Quality pass rate in ${scope.allowedClusters.join(', ')} is ${overview.qualityPassRate}% across ${overview.totalArtisans} artisans.`;
        metrics = [
          { label: lang === 'ta' ? 'தர தேர்ச்சி விகிதம்' : 'Quality Pass Rate', value: `${overview.qualityPassRate}%` },
          { label: lang === 'ta' ? 'சராசரி மதிப்பீடு' : 'Avg Rating', value: `${overview.averageArtisanRating}/100` },
        ];
      } else {
        answer =
          lang === 'ta'
            ? `${scope.allowedClusters.join(', ')} சுருக்கம்: ${overview.totalArtisans} கைவினைஞர்கள் (${overview.activeArtisans} கிடைக்கின்றனர்), ${overview.completedWork.toLocaleString('en-IN')} முடிந்த அலகுகள், ${overview.pendingWork.toLocaleString('en-IN')} நிலுவை அலகுகள், ${overview.qualityPassRate}% தர தேர்ச்சி.`
            : `${scopeLabel} summary: ${overview.totalArtisans} artisans (${overview.activeArtisans} available), ${overview.completedWork.toLocaleString('en-IN')} completed units, ${overview.pendingWork.toLocaleString('en-IN')} pending units, ${overview.delayedWork.toLocaleString('en-IN')} delayed units, and ${overview.qualityPassRate}% quality pass rate.`;
        metrics = [
          { label: lang === 'ta' ? 'கைவினைஞர்கள்' : 'Artisans', value: `${overview.activeArtisans}/${overview.totalArtisans}` },
          { label: lang === 'ta' ? 'முடிந்தது' : 'Completed', value: overview.completedWork.toLocaleString('en-IN') },
          { label: lang === 'ta' ? 'நிலுவை' : 'Pending', value: overview.pendingWork.toLocaleString('en-IN') },
          { label: lang === 'ta' ? 'தர தேர்ச்சி' : 'Quality Pass', value: `${overview.qualityPassRate}%` },
        ];
      }

      res.json({
        roleScope: lang === 'ta' ? `தொகுப்பு வரம்பு: ${scope.allowedClusters.join(', ')}` : scopeLabel,
        answer,
        metrics,
        reminders: remindersPayload,
        canSendReminders,
        calculationBasis:
          lang === 'ta'
            ? `${scope.allowedClusters.join(', ')} பகுதியின் சரிபார்க்கப்பட்ட பணியாளர் & தொகுதி பதிவுகள்`
            : `Verified workforce & batch records within ${scope.allowedClusters.join(', ')}`,
      });
      return;
    }

    // 3. Artisan -> Self-Only Data (Tasks, Earnings, Attendance, Rating) in English or Tamil
    if (!user.organizationId) {
      res.status(403).json({ error: 'Organization context required' });
      return;
    }
    const orgId = user.organizationId;
    const artisan = user.artisanId
      ? await Artisan.findOne({ _id: user.artisanId, organizationId: orgId }).lean()
      : await Artisan.findOne({ userId: user.id, organizationId: orgId }).lean();

    if (!artisan) {
      res.json({
        roleScope: lang === 'ta' ? 'கைவினைஞர் உதவியாளர்' : 'Artisan Assistant',
        answer:
          lang === 'ta'
            ? 'உங்கள் கைவினைஞர் சுயவிவரம் இன்னும் இணைக்கப்படவில்லை.'
            : 'Your artisan profile is not linked yet.',
        metrics: [],
      });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const [assignments, attendanceToday, payments] = await Promise.all([
      ArtisanAssignment.find({ organizationId: orgId, artisanId: artisan._id }).lean(),
      ArtisanAttendance.findOne({ organizationId: orgId, artisanId: artisan._id, date: today }).lean(),
      Payment.find({
        organizationId: orgId,
        artisanId: artisan._id,
        direction: 'artisan_outbound',
      }).lean(),
    ]);

    const active = assignments.filter((a) => ['assigned', 'accepted', 'in_progress'].includes(a.status));
    const assignedQty = active.reduce((s, a) => s + a.allocatedQuantity, 0);
    const completedQty = active.reduce((s, a) => s + a.completedQuantity, 0);
    const pendingQty = Math.max(0, assignedQty - completedQty);
    const totalPaid = payments.filter((p) => p.status === 'paid').reduce((s, p) => s + p.amount, 0);
    const pendingPay = payments
      .filter((p) => ['pending', 'approved'].includes(p.status))
      .reduce((s, p) => s + p.amount, 0);

    const isTa = lang === 'ta';
    let answer = '';
    let metrics: { label: string; value: string }[] = [];
    let remindersPayload: any[] = [];

    if (
      q.includes('remind') ||
      q.includes('due') ||
      q.includes('overdue') ||
      q.includes('urgent') ||
      q.includes('alert') ||
      q.includes('நினைவூ') ||
      q.includes('தாமத') ||
      q.includes('முடிக்க')
    ) {
      const rem = await getTaskRemindersForUser(user, lang);
      remindersPayload = rem.reminders;
      if (rem.reminders.length > 0) {
        answer = isTa
          ? `உங்களுக்கு ${rem.reminders.length} பணி நினைவூட்டல்கள் உள்ளன (${rem.summary.urgent} அவசரம்). முக்கிய பணி: ${rem.reminders[0].title} — ${rem.reminders[0].message}`
          : `You have ${rem.reminders.length} active task reminder(s) (${rem.summary.urgent} urgent). Priority: ${rem.reminders[0].title} — ${rem.reminders[0].message}`;
      } else {
        answer = isTa
          ? 'தற்போது உங்களுக்கு நிலுவையில் அவசர நினைவூட்டல்கள் எதுவும் இல்லை. சிறப்பாக பணியாற்றி வருகிறீர்கள்!'
          : 'You are all caught up — no urgent pending task reminders right now!';
      }
      metrics = [
        { label: isTa ? 'நினைவூட்டல்கள்' : 'Reminders', value: String(rem.summary.total) },
        { label: isTa ? 'அவசரம்' : 'Urgent', value: String(rem.summary.urgent) },
        { label: isTa ? 'மீதமுள்ள அளவு' : 'Pending Qty', value: String(pendingQty) },
      ];
    } else if (q.includes('earn') || q.includes('pay') || q.includes('money') || q.includes('ஊதிய') || q.includes('வருமான') || q.includes('பணம்')) {
      answer = isTa
        ? `உங்கள் மொத்த ஊதியம் ₹${totalPaid.toLocaleString('en-IN')}. நிலுவைத் தொகை ₹${pendingPay.toLocaleString('en-IN')}. ஒரு அலகுக்கான கட்டணம் ₹${artisan.defaultPieceRate}.`
        : `You have been paid ₹${totalPaid.toLocaleString('en-IN')} so far, with ₹${pendingPay.toLocaleString('en-IN')} pending payout. Your piece rate is ₹${artisan.defaultPieceRate}/unit.`;
      metrics = [
        { label: isTa ? 'மொத்த ஊதியம்' : 'Total Paid', value: `₹${totalPaid.toLocaleString('en-IN')}` },
        { label: isTa ? 'நிலுவைத் தொகை' : 'Pending Payout', value: `₹${pendingPay.toLocaleString('en-IN')}` },
      ];
    } else if (q.includes('attend') || q.includes('check') || q.includes('வருகை')) {
      const statusText = attendanceToday
        ? attendanceToday.checkOutTime
          ? isTa
            ? 'இன்றைய பணி நேரம் முடிந்தது (வெளியேறு பதிவு செய்யப்பட்டது)'
            : 'Checked in and checked out for today'
          : isTa
            ? 'இன்று வருகை பதிவு செய்யப்பட்டது'
            : 'Checked in for today'
        : isTa
          ? 'இன்று இன்னும் வருகை பதிவு செய்யப்படவில்லை'
          : 'Not checked in yet today';
      answer = statusText;
      metrics = [{ label: isTa ? 'இன்றைய நிலை' : 'Today', value: today }];
    } else if (q.includes('rating') || q.includes('score') || q.includes('மதிப்பீ')) {
      answer = isTa
        ? `உங்கள் தற்போதைய திறன் மதிப்பீடு ${artisan.currentRating}/100 (தரம்: ${artisan.ratingComponents.quality}%, நேரத்தில் வழங்கல்: ${artisan.ratingComponents.delivery}%).`
        : `Your verified performance rating is ${artisan.currentRating}/100 (Quality: ${artisan.ratingComponents.quality}%, On-time Delivery: ${artisan.ratingComponents.delivery}%).`;
      metrics = [
        { label: isTa ? 'மதிப்பீடு' : 'Rating', value: `${artisan.currentRating}/100` },
        { label: isTa ? 'தரம்' : 'Quality', value: `${artisan.ratingComponents.quality}%` },
      ];
    } else {
      answer = isTa
        ? `வணக்கம் ${artisan.name}! உங்களுக்கு ${active.length} செயலில் உள்ள பணிகள் உள்ளன (ஒதுக்கப்பட்டது: ${assignedQty}, முடிந்தது: ${completedQty}, மீதம்: ${pendingQty}). உங்கள் மதிப்பீடு ${artisan.currentRating}/100.`
        : `Hi ${artisan.name}! You have ${active.length} active task(s) (${assignedQty} assigned, ${completedQty} completed, ${pendingQty} pending). Your current rating is ${artisan.currentRating}/100.`;
      metrics = [
        { label: isTa ? 'செயலில் உள்ள பணிகள்' : 'Active Tasks', value: String(active.length) },
        { label: isTa ? 'மீதமுள்ள அளவு' : 'Pending Qty', value: String(pendingQty) },
        { label: isTa ? 'மதிப்பீடு' : 'Rating', value: `${artisan.currentRating}/100` },
      ];
    }

    res.json({
      roleScope: isTa ? 'கைவினைஞர் உதவியாளர்' : 'Artisan Personal Assistant',
      answer,
      metrics,
      reminders: remindersPayload,
      calculationBasis: isTa ? 'உங்கள் தனிப்பட்ட பதிவுகள்' : 'Your verified personal records only',
    });
  } catch (err) {
    next(err);
  }
});

// Proactive Task Reminders for Cluster Head / Manager / Supervisor & Artisan
router.get('/task-reminders', authenticate, requireTenant, async (req, res, next) => {
  try {
    const lang = req.query.language === 'ta' ? 'ta' : req.user!.languagePreference || 'en';
    const data = await getTaskRemindersForUser(req.user!, lang);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// Cluster Head / Supervisor / Manager sends live AI task reminder notification to Artisan(s)
router.post(
  '/task-reminders/send',
  authenticate,
  requireTenant,
  requireRole('owner', 'super_admin', 'manager', 'cluster_head', 'supervisor'),
  async (req, res, next) => {
    try {
      const schema = z.object({
        batchId: z.string().optional(),
        artisanId: z.string().optional(),
        sendAllPending: z.boolean().optional(),
        customMessage: z.string().max(300).optional(),
      });
      const body = schema.parse(req.body);
      const result = await sendArtisanTaskReminders({
        user: req.user!,
        batchId: body.batchId,
        artisanId: body.artisanId,
        sendAllPending: body.sendAllPending ?? (!body.batchId && !body.artisanId),
        customMessage: body.customMessage,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

// Grounded AI Business Assistant + Inventory / Production / Demand Forecasting Intelligence
router.get('/intelligence', authenticate, requireTenant, requireRole('owner', 'manager', 'cluster_head', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const [orders, products, materials, transactions, artisans, batches] = await Promise.all([
      Order.find({ organizationId: orgId }).populate('productId', 'name sku').lean(),
      Product.find({ organizationId: orgId }).lean(),
      RawMaterial.find({ organizationId: orgId }).lean(),
      InventoryTransaction.find({ organizationId: orgId, type: 'consume' })
        .sort({ createdAt: -1 })
        .limit(200)
        .lean(),
      Artisan.find({ organizationId: orgId }).sort({ currentRating: -1 }).lean(),
      ProductionBatch.find({ organizationId: orgId })
        .populate('orderId', 'orderNumber deliveryDeadline')
        .populate('artisanId', 'name')
        .populate('productId', 'name billOfMaterials')
        .lean(),
    ]);

    const consumeMap = new Map<string, number>();
    for (const tx of transactions) {
      const k = String(tx.rawMaterialId);
      consumeMap.set(k, (consumeMap.get(k) || 0) + tx.quantity);
    }

    const theoreticalConsumeMap = new Map<string, number>();
    for (const b of batches) {
      const prodObj = b.productId as unknown as { billOfMaterials?: Array<{ rawMaterialId: any; quantityPerUnit: number }> };
      const unitsMade = b.verifiedQuantity || b.completedQuantity || 0;
      if (unitsMade > 0 && prodObj?.billOfMaterials) {
        for (const bom of prodObj.billOfMaterials) {
          const mk = String(bom.rawMaterialId);
          theoreticalConsumeMap.set(mk, (theoreticalConsumeMap.get(mk) || 0) + unitsMade * bom.quantityPerUnit);
        }
      }
    }

    const upcomingDemandMap = new Map<string, number>();
    for (const o of orders) {
      if (['draft', 'confirmed', 'awaiting_materials', 'in_production'].includes(o.status)) {
        for (const reqItem of o.materialRequirements || []) {
          const k = String(reqItem.rawMaterialId);
          const unfulfilled = Math.max(0, reqItem.requiredQuantity - reqItem.reservedQuantity);
          upcomingDemandMap.set(k, (upcomingDemandMap.get(k) || 0) + unfulfilled);
        }
      }
    }

    const inventoryIntelligence = materials.map((m) => {
      const idStr = String(m._id);
      const historicalConsumed = consumeMap.get(idStr) || 0;
      const theoreticalConsumed = Number((theoreticalConsumeMap.get(idStr) || 0).toFixed(2));
      const upcomingDemand = upcomingDemandMap.get(idStr) || 0;
      const netAfterUpcoming = m.availableQuantity - upcomingDemand;
      const isLow = m.availableQuantity <= m.minimumStockLevel;
      const predictedShortage = netAfterUpcoming < m.minimumStockLevel;
      const recommendedPurchaseQty = predictedShortage
        ? Math.ceil(Math.max(m.minimumStockLevel * 2 - netAfterUpcoming, upcomingDemand))
        : 0;
      const dailyBurnRate = historicalConsumed > 0 ? Number((historicalConsumed / 30).toFixed(2)) : 0;
      const estimatedDaysRemaining = dailyBurnRate > 0 ? Math.max(0, Math.round(m.availableQuantity / dailyBurnRate)) : null;
      const wastagePct =
        theoreticalConsumed > 0 && historicalConsumed > theoreticalConsumed
          ? Number((((historicalConsumed - theoreticalConsumed) / theoreticalConsumed) * 100).toFixed(1))
          : 0;
      const unusualWastage = wastagePct > 15 && historicalConsumed > 5;
      const advisory =
        recommendedPurchaseQty > 0
          ? `Based on upcoming orders (${upcomingDemand} ${m.unit} unreserved) and ${m.availableQuantity} ${m.unit} available, procurement of ${recommendedPurchaseQty} ${m.unit} is recommended.`
          : `Stock covers upcoming requirements (${m.availableQuantity} ${m.unit} available).`;

      return {
        rawMaterialId: idStr,
        materialCode: m.materialCode,
        name: m.name,
        unit: m.unit,
        availableQuantity: m.availableQuantity,
        reservedQuantity: m.reservedQuantity,
        minimumStockLevel: m.minimumStockLevel,
        historicalConsumed,
        theoreticalConsumed,
        wastagePct,
        unusualWastage,
        estimatedDaysRemaining,
        upcomingOrderDemand: upcomingDemand,
        riskLevel: m.availableQuantity === 0 ? 'critical' : isLow || predictedShortage ? 'high' : 'healthy',
        recommendedPurchaseQty,
        estimatedPurchaseCost: recommendedPurchaseQty * m.unitPurchasePrice,
        advisory,
      };
    });

    const now = Date.now();
    const atRiskOrders = orders
      .filter((o) => !['completed', 'cancelled'].includes(o.status))
      .map((o) => {
        const msLeft = new Date(o.deliveryDeadline).getTime() - now;
        const daysLeft = Math.ceil(msLeft / 86400000);
        const completionPct = o.quantity > 0 ? Math.round((o.producedQuantity / o.quantity) * 100) : 0;
        let risk: 'high' | 'medium' | 'low' = 'low';
        if (daysLeft <= 0 || o.materialReservationStatus === 'shortage') risk = 'high';
        else if (daysLeft <= 7 && completionPct < 60) risk = 'high';
        else if (daysLeft <= 10 && completionPct < 50) risk = 'medium';

        return {
          orderId: String(o._id),
          orderNumber: o.orderNumber,
          orderType: o.orderType,
          status: o.status,
          daysLeft,
          completionPct,
          materialStatus: o.materialReservationStatus,
          risk,
        };
      })
      .filter((o) => o.risk !== 'low');

    const totalCapacity = artisans.reduce((s, a) => s + a.maxCapacity, 0);
    const committedCapacity = artisans.reduce((s, a) => s + a.currentCommittedLoad, 0);
    const utilizationPercent =
      totalCapacity > 0 ? Number(((committedCapacity / totalCapacity) * 100).toFixed(1)) : 0;

    const bottlenecks = batches
      .filter(
        (b) =>
          !['completed', 'quality_checked', 'verified'].includes(b.status) &&
          (b.delayReason !== 'none' || new Date(b.expectedCompletionDate).getTime() < now)
      )
      .map((b) => ({
        batchNumber: b.batchNumber,
        artisanName: (b.artisanId as unknown as { name?: string })?.name || 'Artisan',
        status: b.status,
        delayReason: b.delayReason,
        allocatedQuantity: b.allocatedQuantity,
        completedQuantity: b.completedQuantity,
      }));

    const activeProductionMap = new Map<string, number>();
    for (const b of batches) {
      if (!['completed', 'cancelled'].includes(b.status)) {
        const pId = String((b.productId as any)?._id || b.productId || '');
        const remaining = Math.max(0, b.allocatedQuantity - (b.verifiedQuantity || b.completedQuantity || 0));
        if (pId) activeProductionMap.set(pId, (activeProductionMap.get(pId) || 0) + remaining);
      }
    }

    const productDemandMap = new Map<
      string,
      { productId: string; productName: string; sku: string; totalOrdered: number; orderCount: number }
    >();
    for (const p of products) {
      productDemandMap.set(String(p._id), {
        productId: String(p._id),
        productName: p.name,
        sku: p.sku,
        totalOrdered: 0,
        orderCount: 0,
      });
    }
    for (const o of orders) {
      if (o.status === 'cancelled') continue;
      const pObj = o.productId as unknown as { _id?: any; name?: string; sku?: string };
      const pid = String(pObj?._id || o.productId);
      const cur = productDemandMap.get(pid) || {
        productId: pid,
        productName: pObj?.name || 'Product',
        sku: pObj?.sku || '',
        totalOrdered: 0,
        orderCount: 0,
      };
      cur.totalOrdered += o.quantity;
      cur.orderCount += 1;
      productDemandMap.set(pid, cur);
    }

    const demandBaseline = Array.from(productDemandMap.values()).map((d) => {
      const activeBuffer = activeProductionMap.get(d.productId) || 0;
      const projectedNextCycleDemand = Math.round(d.totalOrdered * 1.15);
      const recommendedProduceQty = Math.max(0, projectedNextCycleDemand - activeBuffer);
      return {
        ...d,
        activeProductionBuffer: activeBuffer,
        projectedNextCycleDemand,
        recommendedProduceQty,
        recommendation:
          recommendedProduceQty > 0
            ? `Produce ${recommendedProduceQty.toLocaleString('en-IN')} units`
            : 'No extra production needed',
        methodology: 'Weighted order velocity (+15% pipeline buffer) minus active batch output',
      };
    });

    res.json({
      inventoryIntelligence,
      productionIntelligence: {
        utilizationPercent,
        totalCapacity,
        committedCapacity,
        availableCapacity: Math.max(0, totalCapacity - committedCapacity),
        atRiskOrders,
        bottlenecks,
        topArtisans: artisans.slice(0, 5).map((a) => ({
          id: String(a._id),
          name: a.name,
          rating: a.currentRating,
          availableCapacity: Math.max(0, a.maxCapacity - a.currentCommittedLoad),
        })),
      },
      demandForecasting: {
        note: 'MVP rule-based baseline derived strictly from recorded organization orders (ML forecasting activates once multi-quarter history accumulates).',
        products: demandBaseline,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Legacy assistant endpoint kept compatible for Owner/Super Admin
router.post('/assistant', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({ question: z.string().min(2) });
    const { question } = schema.parse(req.body);
    const result = await runBusinessChatQuery({
      question,
      organizationId: req.user!.organizationId!,
      role: req.user!.role as 'owner' | 'super_admin',
    });
    res.json({
      question,
      answer: result.answer,
      dataPoints: result.metrics,
      groundedInOrganizationId: result.groundedInOrganizationId,
      generatedAt: result.generatedAt,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
