import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { Artisan } from '../../models/Artisan';
import { ArtisanSkill } from '../../models/ArtisanSkill';
import { ArtisanRatingHistory } from '../../models/ArtisanRatingHistory';
import { ArtisanAttendance } from '../../models/ArtisanAttendance';
import { ArtisanAssignment } from '../../models/ArtisanAssignment';
import { QualityInspection } from '../../models/QualityInspection';
import { User } from '../../models/User';
import { authenticate, requireRole, requireTenant } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';
import { generateSequenceCode } from '../../utils/counters';
import { recordAuditLog } from '../../utils/audit';
import { computeWeightedRating } from '../ratings/ratingEngine';
import { runInTransaction } from '../../utils/transaction';
import { resolveAllowedClusters } from '../analytics/centralAnalyticsEngine';

const router = Router();

const createArtisanSchema = z.object({
  name: z.string().min(2),
  phone: z.string().min(6),
  email: z.string().email().optional(),
  password: z.string().min(6).optional(),
  location: z.string().min(2),
  clusterName: z.string().default('Main Cluster'),
  experienceYears: z.coerce.number().min(0).default(1),
  categories: z.array(z.string()).default([]),
  maxCapacity: z.coerce.number().int().min(1),
  availability: z.enum(['available', 'busy', 'unavailable', 'suspended']).default('available'),
  paymentPreference: z.enum(['piece_rate', 'daily_wage', 'batch_based']).default('piece_rate'),
  defaultPieceRate: z.coerce.number().min(0).default(25),
  dailyWageRate: z.coerce.number().min(0).default(550),
  skills: z
    .array(
      z.object({
        skillName: z.string().min(2),
        category: z.string().default('General'),
        proficiency: z.enum(['beginner', 'intermediate', 'expert']).default('intermediate'),
        proficiencyScore: z.coerce.number().min(0).max(100).default(80),
        yearsOfExperience: z.coerce.number().min(0).default(1),
      })
    )
    .default([]),
});

router.get('/', authenticate, requireTenant, requireRole('owner', 'manager', 'cluster_head', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const allowedClusters = resolveAllowedClusters(req.user!);
    const artFilter: Record<string, unknown> = { organizationId: orgId };
    if (allowedClusters) artFilter.clusterName = { $in: allowedClusters };
    const [artisans, skills] = await Promise.all([
      Artisan.find(artFilter).sort({ currentRating: -1 }).lean(),
      ArtisanSkill.find({ organizationId: orgId }).lean(),
    ]);

    const skillMap = new Map<string, typeof skills>();
    for (const s of skills) {
      const k = String(s.artisanId);
      const list = skillMap.get(k) || [];
      list.push(s);
      skillMap.set(k, list);
    }

    const enriched = artisans.map((a) => ({
      ...a,
      availableCapacity: Math.max(0, a.maxCapacity - a.currentCommittedLoad),
      skills: skillMap.get(String(a._id)) || [],
    }));

    res.json({ artisans: enriched });
  } catch (err) {
    next(err);
  }
});

router.post('/', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const body = createArtisanSchema.parse(req.body);
    const orgId = req.user!.organizationId!;
    const artisanCode = await generateSequenceCode(Artisan, orgId, 'ART', 'artisanCode');

    const result = await runInTransaction(async (session) => {
      const artisanPayload = {
        organizationId: orgId,
        artisanCode,
        name: body.name,
        phone: body.phone,
        location: body.location,
        clusterName: body.clusterName,
        experienceYears: body.experienceYears,
        categories: body.categories,
        maxCapacity: body.maxCapacity,
        currentCommittedLoad: 0,
        availability: body.availability,
        paymentPreference: body.paymentPreference,
        defaultPieceRate: body.defaultPieceRate,
        dailyWageRate: body.dailyWageRate,
        currentRating: 75,
        ratingComponents: {
          quality: 75,
          delivery: 75,
          efficiency: 75,
          completion: 75,
          feedback: 75,
        },
        isProvisional: true,
      };

      const artisan = session
        ? (await Artisan.create([artisanPayload], { session }))[0]
        : await Artisan.create(artisanPayload);

      if (body.email) {
        const exists = await User.findOne({ email: body.email.toLowerCase() });
        if (exists) throw new AppError('A user with this email already exists', 409);

        const passwordHash = await bcrypt.hash(body.password || 'artisan123', 10);
        const userPayload = {
          organizationId: orgId,
          artisanId: artisan._id,
          name: body.name,
          email: body.email.toLowerCase(),
          phone: body.phone,
          passwordHash,
          role: 'artisan' as const,
          status: 'active' as const,
        };
        const user = session
          ? (await User.create([userPayload], { session }))[0]
          : await User.create(userPayload);
        artisan.userId = user._id;
        await artisan.save(session ? { session } : undefined);
      }

      for (const s of body.skills) {
        const skillDoc = {
          organizationId: orgId,
          artisanId: artisan._id,
          ...s,
        };
        if (session) await ArtisanSkill.create([skillDoc], { session });
        else await ArtisanSkill.create(skillDoc);
      }

      await recordAuditLog({
        organizationId: orgId,
        actorId: req.user!.id,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        action: 'ARTISAN_REGISTERED',
        entityType: 'Artisan',
        entityId: String(artisan._id),
        summary: `Registered artisan ${artisan.name} (${artisanCode}) with capacity ${artisan.maxCapacity}`,
        session,
      });

      return artisan;
    });

    res.status(201).json({ artisan: result });
  } catch (err) {
    next(err);
  }
});

// Attendance overview & verification
router.get('/attendance/list', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const filter: Record<string, unknown> = { organizationId: req.user!.organizationId };
    if (req.query.date) filter.date = req.query.date;
    const records = await ArtisanAttendance.find(filter)
      .populate('artisanId', 'name artisanCode clusterName')
      .populate('verifiedBy', 'name')
      .sort({ date: -1, createdAt: -1 })
      .limit(200)
      .lean();
    res.json({ attendance: records });
  } catch (err) {
    next(err);
  }
});

router.post('/attendance/mark', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      artisanId: z.string(),
      date: z.string(),
      status: z.enum(['present', 'half_day', 'absent', 'leave']),
      hoursWorked: z.coerce.number().min(0).max(24).default(8),
      notes: z.string().optional().default(''),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const record = await ArtisanAttendance.findOneAndUpdate(
      { organizationId: orgId, artisanId: body.artisanId, date: body.date },
      {
        status: body.status,
        hoursWorked: body.hoursWorked,
        notes: body.notes,
        verifiedBy: req.user!.id,
        verifiedAt: new Date(),
      },
      { new: true, upsert: true }
    );
    res.json({ attendance: record });
  } catch (err) {
    next(err);
  }
});

router.patch('/attendance/:id/verify', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const record = await ArtisanAttendance.findOneAndUpdate(
      { _id: req.params.id, organizationId: req.user!.organizationId },
      { verifiedBy: req.user!.id, verifiedAt: new Date() },
      { new: true }
    );
    if (!record) throw new AppError('Attendance record not found', 404);
    res.json({ attendance: record });
  } catch (err) {
    next(err);
  }
});

// Skills directory
router.get('/skills/all', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const skills = await ArtisanSkill.find({ organizationId: req.user!.organizationId })
      .populate('artisanId', 'name artisanCode clusterName currentRating')
      .sort({ skillName: 1 })
      .lean();
    res.json({ skills });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/skills', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      skillName: z.string().min(2),
      category: z.string().default('General'),
      proficiency: z.enum(['beginner', 'intermediate', 'expert']).default('intermediate'),
      proficiencyScore: z.coerce.number().min(0).max(100).default(80),
      yearsOfExperience: z.coerce.number().min(0).default(1),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;
    const artisan = await Artisan.findOne({ _id: req.params.id, organizationId: orgId });
    if (!artisan) throw new AppError('Artisan not found', 404);

    const skill = await ArtisanSkill.findOneAndUpdate(
      { organizationId: orgId, artisanId: artisan._id, skillName: body.skillName },
      body,
      { new: true, upsert: true }
    );
    res.status(201).json({ skill });
  } catch (err) {
    next(err);
  }
});

// Artisan Performance Profile
router.get('/:id', authenticate, requireTenant, requireRole('owner', 'manager', 'cluster_head', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const allowedClusters = resolveAllowedClusters(req.user!);
    const artisan = await Artisan.findOne({ _id: req.params.id, organizationId: orgId }).lean();
    if (!artisan) throw new AppError('Artisan not found', 404);
    if (allowedClusters && !allowedClusters.includes(artisan.clusterName)) {
      throw new AppError(`Access denied to artisan outside assigned cluster`, 403);
    }

    const [skills, ratingHistory, assignments, inspections, attendance] = await Promise.all([
      ArtisanSkill.find({ organizationId: orgId, artisanId: artisan._id }).lean(),
      ArtisanRatingHistory.find({ organizationId: orgId, artisanId: artisan._id })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      ArtisanAssignment.find({ organizationId: orgId, artisanId: artisan._id })
        .populate('orderId', 'orderNumber orderType')
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      QualityInspection.find({ organizationId: orgId, artisanId: artisan._id })
        .sort({ createdAt: -1 })
        .limit(10)
        .lean(),
      ArtisanAttendance.find({ organizationId: orgId, artisanId: artisan._id })
        .sort({ date: -1 })
        .limit(15)
        .lean(),
    ]);

    const totalUnits = artisan.totalApprovedUnits + artisan.totalRejectedUnits;
    const rejectionRate =
      totalUnits > 0 ? Number(((artisan.totalRejectedUnits / totalUnits) * 100).toFixed(2)) : 0;
    const onTimePercent =
      artisan.totalDeliveriesCount > 0
        ? Number(((artisan.onTimeDeliveriesCount / artisan.totalDeliveriesCount) * 100).toFixed(1))
        : 100;

    // Performance improvement suggestions derived from real component scores
    const suggestions: string[] = [];
    if (artisan.ratingComponents.quality < 85) {
      suggestions.push('Focus on pre-submission finishing checks to reduce defect rejections.');
    }
    if (artisan.ratingComponents.delivery < 85) {
      suggestions.push('Flag raw material delays early so deadlines are not impacted.');
    }
    if (artisan.ratingComponents.efficiency < 85) {
      suggestions.push('Consider smaller batch targets to maintain steady daily throughput.');
    }
    if (artisan.isProvisional) {
      suggestions.push('Provisional rating: complete 3+ verified batches to unlock full cluster weighting.');
    }
    if (suggestions.length === 0) {
      suggestions.push('Consistent top-tier performer. Eligible for priority enterprise bulk allocations.');
    }

    res.json({
      artisan: {
        ...artisan,
        availableCapacity: Math.max(0, artisan.maxCapacity - artisan.currentCommittedLoad),
        rejectionRate,
        onTimePercent,
      },
      skills,
      ratingHistory,
      assignments,
      inspections,
      attendance,
      suggestions,
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      availability: z.enum(['available', 'busy', 'unavailable', 'suspended']).optional(),
      maxCapacity: z.coerce.number().int().min(1).optional(),
      clusterName: z.string().optional(),
      defaultPieceRate: z.coerce.number().min(0).optional(),
    });
    const body = schema.parse(req.body);
    const artisan = await Artisan.findOneAndUpdate(
      { _id: req.params.id, organizationId: req.user!.organizationId },
      body,
      { new: true }
    );
    if (!artisan) throw new AppError('Artisan not found', 404);
    res.json({ artisan });
  } catch (err) {
    next(err);
  }
});

// Auditable manual rating adjustment (never silent!)
router.post('/:id/rating-adjust', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      components: z.object({
        quality: z.coerce.number().min(0).max(100),
        delivery: z.coerce.number().min(0).max(100),
        efficiency: z.coerce.number().min(0).max(100),
        completion: z.coerce.number().min(0).max(100),
        feedback: z.coerce.number().min(0).max(100),
      }),
      reason: z.string().min(5),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const artisan = await Artisan.findOne({ _id: req.params.id, organizationId: orgId });
    if (!artisan) throw new AppError('Artisan not found', 404);

    const previousRating = artisan.currentRating;
    const newOverall = computeWeightedRating(body.components);
    artisan.ratingComponents = body.components;
    artisan.currentRating = newOverall;
    await artisan.save();

    const history = await ArtisanRatingHistory.create({
      organizationId: orgId,
      artisanId: artisan._id,
      previousRating,
      overallRating: newOverall,
      components: body.components,
      reason: body.reason,
      isManualAdjustment: true,
      adjustedBy: req.user!.id,
      disputeStatus: 'none',
    });

    await recordAuditLog({
      organizationId: orgId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'ARTISAN_RATING_MANUALLY_ADJUSTED',
      entityType: 'Artisan',
      entityId: String(artisan._id),
      summary: `Manual rating adjustment for ${artisan.name}: ${previousRating} -> ${newOverall}. Reason: ${body.reason}`,
      previousState: { currentRating: previousRating },
      newState: { currentRating: newOverall, components: body.components },
    });

    res.json({ artisan, history });
  } catch (err) {
    next(err);
  }
});

// Resolve rating dispute
router.post('/ratings/:historyId/resolve-dispute', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      status: z.enum(['resolved', 'dismissed']),
      resolution: z.string().min(3),
    });
    const body = schema.parse(req.body);
    const record = await ArtisanRatingHistory.findOneAndUpdate(
      { _id: req.params.historyId, organizationId: req.user!.organizationId },
      { disputeStatus: body.status, disputeResolution: body.resolution },
      { new: true }
    );
    if (!record) throw new AppError('Rating history entry not found', 404);
    res.json({ ratingHistory: record });
  } catch (err) {
    next(err);
  }
});

export default router;
