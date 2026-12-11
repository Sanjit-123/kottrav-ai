import { Types } from 'mongoose';
import { AuthUser } from '../../middleware/auth';
import { Artisan } from '../../models/Artisan';
import { ArtisanAssignment } from '../../models/ArtisanAssignment';
import { ArtisanAttendance } from '../../models/ArtisanAttendance';
import { Notification } from '../../models/Notification';
import { getClusterWorkforceAnalytics } from '../analytics/centralAnalyticsEngine';
import { createNotification } from '../../utils/notify';
import { recordAuditLog } from '../../utils/audit';
import { AppError } from '../../middleware/errorHandler';

export interface TaskReminderItem {
  id: string;
  urgency: 'high' | 'medium' | 'low';
  category:
    | 'overdue'
    | 'approaching_deadline'
    | 'awaiting_verification'
    | 'rework'
    | 'unaccepted'
    | 'attendance'
    | 'supervisor_reminder';
  title: string;
  message: string;
  actionLabel: string;
  actionPath: string;
  batchId?: string;
  batchNumber?: string;
  artisanId?: string;
  artisanName?: string;
  notificationId?: string;
  dueDate?: string;
  pendingQuantity?: number;
}

export async function getTaskRemindersForUser(
  user: AuthUser,
  language?: 'en' | 'ta'
) {
  const orgId = user.organizationId;
  if (!orgId) {
    return {
      roleScope: user.role,
      summary: { total: 0, urgent: 0, overdue: 0, dueSoon: 0, awaitingVerification: 0, rework: 0 },
      reminders: [] as TaskReminderItem[],
    };
  }

  const lang = language || user.languagePreference || 'en';
  const isTa = lang === 'ta';

  // 1. Cluster Head / Manager / Supervisor / Owner -> Cluster-Scoped Production Follow-up Reminders
  if (['manager', 'cluster_head', 'supervisor', 'owner'].includes(user.role)) {
    const data = await getClusterWorkforceAnalytics(orgId, user, {});
    const { scope, pendingWorkMonitoring } = data;
    const reminders: TaskReminderItem[] = [];

    for (const w of pendingWorkMonitoring.items) {
      if (w.monitoringStatus === 'Completed') continue;

      const dueStr = new Date(w.expectedCompletionDate).toLocaleDateString(
        isTa ? 'ta-IN' : 'en-IN',
        {
          day: 'numeric',
          month: 'short',
        }
      );

      if (w.monitoringStatus === 'Delayed') {
        reminders.push({
          id: `delay-${w.batchId}`,
          urgency: 'high',
          category: 'overdue',
          title: isTa
            ? `காலதாமதம்: ${w.batchNumber} (${w.artisanName})`
            : `Overdue: ${w.batchNumber} (${w.artisanName})`,
          message: isTa
            ? `${w.productName} பணியின் ${w.pendingQuantity} அலகுகள் காலக்கெடு (${dueStr}) கடந்துவிட்டன. ${w.artisanName}-ஐ தொடர்பு கொள்ளவும்.`
            : `${w.pendingQuantity} pending unit(s) of ${w.productName} crossed deadline (${dueStr}). Follow up with ${w.artisanName} or reallocate.`,
          actionLabel: isTa ? 'நினைவூட்டல் அனுப்பு' : 'Remind Artisan',
          actionPath: '/workforce-analytics',
          batchId: w.batchId,
          batchNumber: w.batchNumber,
          artisanId: w.artisanId,
          artisanName: w.artisanName,
          dueDate: String(w.expectedCompletionDate),
          pendingQuantity: w.pendingQuantity,
        });
      } else if (w.monitoringStatus === 'Rework Required') {
        reminders.push({
          id: `rework-${w.batchId}`,
          urgency: 'high',
          category: 'rework',
          title: isTa ? `மீள்வேலை தேவை: ${w.batchNumber}` : `Rework Required: ${w.batchNumber}`,
          message: isTa
            ? `${w.artisanName} (${w.productName}) பணியில் ${w.rejectedQuantity || w.pendingQuantity} அலகுகளுக்கு மீள்வேலை தேவை.`
            : `${w.rejectedQuantity || w.pendingQuantity} unit(s) require rework by ${w.artisanName} on ${w.productName}.`,
          actionLabel: isTa ? 'நினைவூட்டல் அனுப்பு' : 'Remind Artisan',
          actionPath: '/workforce-analytics',
          batchId: w.batchId,
          batchNumber: w.batchNumber,
          artisanId: w.artisanId,
          artisanName: w.artisanName,
          dueDate: String(w.expectedCompletionDate),
          pendingQuantity: w.pendingQuantity,
        });
      } else if (w.monitoringStatus === 'Awaiting Verification') {
        reminders.push({
          id: `verify-${w.batchId}`,
          urgency: 'medium',
          category: 'awaiting_verification',
          title: isTa
            ? `சரிபார்க்கவும்: ${w.batchNumber} (${w.artisanName})`
            : `Verify Work: ${w.batchNumber} (${w.artisanName})`,
          message: isTa
            ? `${w.artisanName} சமர்ப்பித்த ${w.completedQuantity} அலகுகள் சரிபார்ப்புக்குக் காத்திருக்கின்றன.`
            : `${w.completedQuantity} unit(s) submitted by ${w.artisanName} are waiting for supervisor verification.`,
          actionLabel: isTa ? 'இப்போது சரிபார்' : 'Verify Now',
          actionPath: '/workforce-analytics',
          batchId: w.batchId,
          batchNumber: w.batchNumber,
          artisanId: w.artisanId,
          artisanName: w.artisanName,
          dueDate: String(w.expectedCompletionDate),
          pendingQuantity: w.pendingQuantity,
        });
      } else if (w.monitoringStatus === 'Approaching Deadline') {
        reminders.push({
          id: `soon-${w.batchId}`,
          urgency: 'medium',
          category: 'approaching_deadline',
          title: isTa
            ? `கெடு நெருங்குகிறது (${dueStr}): ${w.batchNumber}`
            : `Due Soon (${dueStr}): ${w.batchNumber}`,
          message: isTa
            ? `${w.artisanName} (${w.productName}) பணியில் ${w.pendingQuantity} அலகுகள் நிலுவையில் உள்ளன. கெடுவுக்கு முன் நினைவூட்டவும்.`
            : `${w.artisanName} has ${w.pendingQuantity} pending unit(s) on ${w.productName}. Send a gentle nudge before deadline.`,
          actionLabel: isTa ? 'நினைவூட்டல் அனுப்பு' : 'Remind Artisan',
          actionPath: '/workforce-analytics',
          batchId: w.batchId,
          batchNumber: w.batchNumber,
          artisanId: w.artisanId,
          artisanName: w.artisanName,
          dueDate: String(w.expectedCompletionDate),
          pendingQuantity: w.pendingQuantity,
        });
      }
    }

    // Sort high urgency before medium before low
    const rank = { high: 0, medium: 1, low: 2 };
    reminders.sort((a, b) => rank[a.urgency] - rank[b.urgency]);

    return {
      roleScope: `Cluster Scope: ${scope.allowedClusters.join(', ')}`,
      summary: {
        total: reminders.length,
        urgent: reminders.filter((r) => r.urgency === 'high').length,
        overdue: pendingWorkMonitoring.summary.delayed,
        dueSoon: pendingWorkMonitoring.summary.approachingDeadline,
        awaitingVerification: pendingWorkMonitoring.summary.awaitingVerification,
        rework: pendingWorkMonitoring.summary.reworkRequired,
      },
      reminders,
    };
  }

  // 2. Artisan -> Strictly Self-Only Task & Attendance Reminders (EN & TA)
  if (user.role === 'artisan') {
    const artisan = user.artisanId
      ? await Artisan.findOne({ _id: user.artisanId, organizationId: orgId }).lean()
      : await Artisan.findOne({ userId: user.id, organizationId: orgId }).lean();

    if (!artisan) {
      return {
        roleScope: isTa ? 'கைவினைஞர் நினைவூட்டல்' : 'Artisan Reminders',
        summary: { total: 0, urgent: 0, overdue: 0, dueSoon: 0, awaitingVerification: 0, rework: 0 },
        reminders: [] as TaskReminderItem[],
      };
    }

    const today = new Date().toISOString().slice(0, 10);
    const now = Date.now();
    const threeDaysMs = 3 * 24 * 60 * 60 * 1000;

    const [assignments, attendanceToday, unreadNotifs] = await Promise.all([
      ArtisanAssignment.find({ organizationId: orgId, artisanId: artisan._id })
        .populate({
          path: 'batchId',
          select: 'batchNumber status expectedCompletionDate productId',
          populate: { path: 'productId', select: 'name' },
        })
        .populate('orderId', 'orderNumber')
        .sort({ expectedCompletionDate: 1 })
        .lean(),
      ArtisanAttendance.findOne({ organizationId: orgId, artisanId: artisan._id, date: today }).lean(),
      Notification.find({
        organizationId: orgId,
        userId: user.id,
        isRead: false,
        type: { $in: ['assignment', 'delay'] },
      })
        .sort({ createdAt: -1 })
        .limit(5)
        .lean(),
    ]);

    const reminders: TaskReminderItem[] = [];

    // Supervisor / Cluster Head manual or AI-triggered notifications for this artisan
    for (const n of unreadNotifs) {
      reminders.push({
        id: `notif-${n._id}`,
        urgency: n.type === 'delay' ? 'high' : 'medium',
        category: 'supervisor_reminder',
        title: isTa ? 'மேற்பார்வையாளர் பணி நினைவூட்டல்' : n.title,
        message: n.message,
        actionLabel: isTa ? 'பணிகளைப் பார்' : 'Open Tasks',
        actionPath: '/artisan/tasks',
        notificationId: String(n._id),
      });
    }

    let overdueCount = 0;
    let dueSoonCount = 0;
    let reworkCount = 0;

    for (const a of assignments) {
      const batchObj = a.batchId as unknown as {
        _id?: Types.ObjectId;
        batchNumber?: string;
        status?: string;
        productId?: { name?: string };
      } | null;
      if (
        !['assigned', 'accepted', 'in_progress'].includes(a.status) &&
        batchObj?.status !== 'rework_required'
      ) {
        continue;
      }

      const pendingQty = Math.max(0, a.allocatedQuantity - a.completedQuantity);
      const batchNo = batchObj?.batchNumber || 'Batch';
      const prodName = batchObj?.productId?.name || (isTa ? 'தயாரிப்பு' : 'Product');
      const dueTs = new Date(a.expectedCompletionDate).getTime();
      const dueStr = new Date(a.expectedCompletionDate).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
      });

      if (batchObj?.status === 'rework_required') {
        reworkCount += 1;
        reminders.push({
          id: `art-rework-${a._id}`,
          urgency: 'high',
          category: 'rework',
          title: isTa ? `மீள்வேலை தேவை: ${batchNo}` : `Rework Required: ${batchNo}`,
          message: isTa
            ? `${prodName} தொகுப்பில் ${pendingQty} அலகுகளை சரிசெய்து புதுப்பிக்கவும்.`
            : `${prodName} needs rework completion (${pendingQty} pending unit(s)).`,
          actionLabel: isTa ? 'முன்னேற்றத்தை புதுப்பி' : 'Update Task',
          actionPath: '/artisan/tasks',
          batchNumber: batchNo,
          dueDate: String(a.expectedCompletionDate),
          pendingQuantity: pendingQty,
        });
      } else if (dueTs < now && pendingQty > 0) {
        overdueCount += 1;
        reminders.push({
          id: `art-overdue-${a._id}`,
          urgency: 'high',
          category: 'overdue',
          title: isTa ? `காலதாமதமான பணி: ${batchNo}` : `Overdue Task: ${batchNo}`,
          message: isTa
            ? `${prodName} (${pendingQty} அலகுகள் மீதம்) ${dueStr} அன்று முடிய வேண்டியது. தயவுசெய்து இன்றே முன்னேற்றத்தை புதுப்பிக்கவும்.`
            : `${prodName} has ${pendingQty} pending unit(s) past due (${dueStr}). Please update progress today.`,
          actionLabel: isTa ? 'இப்போது புதுப்பி' : 'Update Progress',
          actionPath: '/artisan/tasks',
          batchNumber: batchNo,
          dueDate: String(a.expectedCompletionDate),
          pendingQuantity: pendingQty,
        });
      } else if (a.status === 'assigned') {
        dueSoonCount += 1;
        reminders.push({
          id: `art-accept-${a._id}`,
          urgency: 'medium',
          category: 'unaccepted',
          title: isTa ? `புதிய பணி ஒதுக்கீடு: ${batchNo}` : `New Task Waiting: ${batchNo}`,
          message: isTa
            ? `${prodName} (${a.allocatedQuantity} அலகுகள், கடைசி நாள் ${dueStr}) பணியை ஏற்றுக்கொண்டு தொடங்கவும்.`
            : `Accept ${prodName} (${a.allocatedQuantity} units, due ${dueStr}) to begin production.`,
          actionLabel: isTa ? 'பணியை ஏற்றுக்கொள்' : 'Accept Task',
          actionPath: '/artisan/tasks',
          batchNumber: batchNo,
          dueDate: String(a.expectedCompletionDate),
          pendingQuantity: pendingQty,
        });
      } else if (dueTs - now <= threeDaysMs && pendingQty > 0) {
        dueSoonCount += 1;
        reminders.push({
          id: `art-soon-${a._id}`,
          urgency: 'medium',
          category: 'approaching_deadline',
          title: isTa ? `கெடு நெருங்குகிறது (${dueStr}): ${batchNo}` : `Due Soon (${dueStr}): ${batchNo}`,
          message: isTa
            ? `${prodName} பணியில் இன்னும் ${pendingQty} அலகுகள் முடிக்க வேண்டியுள்ளது.`
            : `${pendingQty} unit(s) remaining for ${prodName} before ${dueStr}.`,
          actionLabel: isTa ? 'முன்னேற்றத்தை புதுப்பி' : 'Update Progress',
          actionPath: '/artisan/tasks',
          batchNumber: batchNo,
          dueDate: String(a.expectedCompletionDate),
          pendingQuantity: pendingQty,
        });
      }
    }

    if (!attendanceToday) {
      reminders.push({
        id: `art-attend-${today}`,
        urgency: 'low',
        category: 'attendance',
        title: isTa ? 'இன்றைய வருகை பதிவு' : 'Daily Attendance Check-In',
        message: isTa
          ? 'இன்று உங்கள் பணி வருகையை இன்னும் பதிவு செய்யவில்லை. வருகை பக்கத்தில் பதிவு செய்யவும்.'
          : "You haven't checked in for today yet. Tap Check In Now to log attendance.",
        actionLabel: isTa ? 'வருகை பதிவு செய்' : 'Check In',
        actionPath: '/artisan/attendance',
      });
    }

    const rank = { high: 0, medium: 1, low: 2 };
    reminders.sort((a, b) => rank[a.urgency] - rank[b.urgency]);

    return {
      roleScope: isTa ? 'கைவினைஞர் நினைவூட்டல்' : 'Artisan Personal Reminders',
      summary: {
        total: reminders.length,
        urgent: reminders.filter((r) => r.urgency === 'high').length,
        overdue: overdueCount,
        dueSoon: dueSoonCount,
        awaitingVerification: 0,
        rework: reworkCount,
      },
      reminders,
    };
  }

  return {
    roleScope: user.role,
    summary: { total: 0, urgent: 0, overdue: 0, dueSoon: 0, awaitingVerification: 0, rework: 0 },
    reminders: [] as TaskReminderItem[],
  };
}

export async function sendArtisanTaskReminders(params: {
  user: AuthUser;
  batchId?: string;
  artisanId?: string;
  sendAllPending?: boolean;
  customMessage?: string;
}) {
  const { user, batchId, artisanId, sendAllPending, customMessage } = params;
  const orgId = user.organizationId;
  if (!orgId) throw new AppError('Organization context required', 403);

  // Enforce Cluster Scope strictly using central analytics engine
  const data = await getClusterWorkforceAnalytics(orgId, user, {});
  const items = data.pendingWorkMonitoring.items.filter((w) => w.monitoringStatus !== 'Completed');

  const targets = batchId
    ? items.filter((w) => w.batchId === batchId)
    : artisanId
      ? items.filter((w) => w.artisanId === artisanId)
      : sendAllPending
        ? items.filter((w) =>
            ['Delayed', 'Approaching Deadline', 'Rework Required', 'On Track'].includes(w.monitoringStatus) &&
            w.pendingQuantity > 0
          )
        : [];

  if (batchId && targets.length === 0) {
    throw new AppError('Batch not found inside your authorized cluster scope or already completed', 404);
  }

  let sentCount = 0;
  const remindedArtisans: { artisanId: string; artisanName: string; batchNumber: string }[] = [];

  for (const w of targets) {
    const artisan = await Artisan.findOne({ _id: w.artisanId, organizationId: orgId }).lean();
    if (!artisan) continue;

    const dueStr = new Date(w.expectedCompletionDate).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
    });
    const isUrgent = w.monitoringStatus === 'Delayed' || w.monitoringStatus === 'Rework Required';
    const msg =
      customMessage?.trim() ||
      `Kottrav.ai Reminder from ${user.name}: Please update progress on ${w.batchNumber} (${w.productName}) — ${w.pendingQuantity} pending unit(s), due ${dueStr}.`;

    await createNotification({
      organizationId: orgId,
      userId: artisan.userId || null,
      targetRoles: artisan.userId ? [] : ['supervisor'],
      type: isUrgent ? 'delay' : 'assignment',
      title: isUrgent ? `Urgent Task Reminder: ${w.batchNumber}` : `Task Completion Reminder: ${w.batchNumber}`,
      message: msg,
      link: '/artisan/tasks',
    });

    await recordAuditLog({
      organizationId: orgId,
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      action: 'AI_TASK_REMINDER_SENT',
      entityType: 'ProductionBatch',
      entityId: w.batchId,
      summary: `Sent AI task reminder to ${w.artisanName} for ${w.batchNumber} (${w.pendingQuantity} pending units)`,
    });

    sentCount += 1;
    remindedArtisans.push({
      artisanId: w.artisanId,
      artisanName: w.artisanName,
      batchNumber: w.batchNumber,
    });
  }

  return {
    sentCount,
    clusterScope: data.scope.allowedClusters,
    remindedArtisans,
    message:
      sentCount > 0
        ? `Sent ${sentCount} task reminder(s) to artisans in ${data.scope.allowedClusters.join(', ')}.`
        : 'No pending or overdue tasks require reminders right now.',
  };
}
