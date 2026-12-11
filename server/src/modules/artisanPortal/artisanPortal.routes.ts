import { Router } from 'express';
import { z } from 'zod';
import { Artisan } from '../../models/Artisan';
import { ArtisanSkill } from '../../models/ArtisanSkill';
import { ArtisanAssignment } from '../../models/ArtisanAssignment';
import { ProductionBatch } from '../../models/ProductionBatch';
import { ArtisanAttendance } from '../../models/ArtisanAttendance';
import { ArtisanRatingHistory } from '../../models/ArtisanRatingHistory';
import { ArtisanQuery } from '../../models/ArtisanQuery';
import { Payment } from '../../models/Payment';
import { authenticate, requireRole, requireTenant } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';
import { createNotification } from '../../utils/notify';

const router = Router();

// Strictly enforce Artisan self-only data access (Business Rule 2)
async function getAuthenticatedArtisan(userId: string, organizationId: string, artisanId: string | null) {
  let artisan = artisanId
    ? await Artisan.findOne({ _id: artisanId, organizationId })
    : await Artisan.findOne({ userId, organizationId });

  if (!artisan) {
    throw new AppError('Artisan profile not linked to your account', 403);
  }
  return artisan;
}

router.get('/home', authenticate, requireTenant, requireRole('artisan'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const artisan = await getAuthenticatedArtisan(req.user!.id, orgId, req.user!.artisanId);
    const today = new Date().toISOString().slice(0, 10);

    const [assignments, attendanceToday, payments] = await Promise.all([
      ArtisanAssignment.find({ organizationId: orgId, artisanId: artisan._id })
        .populate('orderId', 'orderNumber deliveryDeadline')
        .populate({
          path: 'batchId',
          select: 'batchNumber allocatedQuantity completedQuantity verifiedQuantity approvedQuantity status expectedCompletionDate productId',
          populate: { path: 'productId', select: 'name sku' },
        })
        .sort({ createdAt: -1 })
        .lean(),
      ArtisanAttendance.findOne({
        organizationId: orgId,
        artisanId: artisan._id,
        date: today,
      }).lean(),
      Payment.find({
        organizationId: orgId,
        artisanId: artisan._id,
        direction: 'artisan_outbound',
      })
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const activeAssignments = assignments.filter((a) =>
      ['assigned', 'accepted', 'in_progress'].includes(a.status)
    );
    const assignedQty = activeAssignments.reduce((s, a) => s + a.allocatedQuantity, 0);
    const completedQty = activeAssignments.reduce((s, a) => s + a.completedQuantity, 0);
    const pendingQty = Math.max(0, assignedQty - completedQty);

    const thisMonthPrefix = today.slice(0, 7);
    const monthlyEarnings = payments
      .filter(
        (p) =>
          p.status === 'paid' &&
          new Date(p.paidAt || p.createdAt).toISOString().slice(0, 7) === thisMonthPrefix
      )
      .reduce((s, p) => s + p.amount, 0);

    const pendingAmount = payments
      .filter((p) => ['pending', 'approved'].includes(p.status))
      .reduce((s, p) => s + p.amount, 0);

    res.json({
      artisan,
      todayStats: {
        activeTasksCount: activeAssignments.length,
        assignedQuantity: assignedQty,
        completedQuantity: completedQty,
        pendingQuantity: pendingQty,
        attendanceStatus: attendanceToday
          ? attendanceToday.checkOutTime
            ? 'checked_out'
            : 'checked_in'
          : 'not_checked_in',
        currentRating: artisan.currentRating,
        monthlyEarnings,
        pendingAmount,
      },
      todaysTasks: activeAssignments.slice(0, 5),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/tasks', authenticate, requireTenant, requireRole('artisan'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const artisan = await getAuthenticatedArtisan(req.user!.id, orgId, req.user!.artisanId);
    const assignments = await ArtisanAssignment.find({
      organizationId: orgId,
      artisanId: artisan._id,
    })
      .populate('orderId', 'orderNumber orderType deliveryDeadline deliveryLocation')
      .populate({
        path: 'batchId',
        populate: { path: 'productId', select: 'name sku category' },
      })
      .sort({ createdAt: -1 })
      .lean();

    res.json({ tasks: assignments });
  } catch (err) {
    next(err);
  }
});

router.post('/tasks/:assignmentId/accept', authenticate, requireTenant, requireRole('artisan'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const artisan = await getAuthenticatedArtisan(req.user!.id, orgId, req.user!.artisanId);

    const assignment = await ArtisanAssignment.findOne({
      _id: req.params.assignmentId,
      organizationId: orgId,
      artisanId: artisan._id,
    });
    if (!assignment) throw new AppError('Assignment not found', 404);

    assignment.status = 'accepted';
    assignment.acceptedAt = new Date();
    await assignment.save();

    await ProductionBatch.findOneAndUpdate(
      { _id: assignment.batchId, organizationId: orgId, status: 'pending' },
      { status: 'in_progress' }
    );

    res.json({ assignment });
  } catch (err) {
    next(err);
  }
});

router.post('/tasks/:assignmentId/progress', authenticate, requireTenant, requireRole('artisan'), async (req, res, next) => {
  try {
    const schema = z.object({
      completedQuantity: z.coerce.number().int().min(0),
      submitForVerification: z.boolean().default(false),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;
    const artisan = await getAuthenticatedArtisan(req.user!.id, orgId, req.user!.artisanId);

    const assignment = await ArtisanAssignment.findOne({
      _id: req.params.assignmentId,
      organizationId: orgId,
      artisanId: artisan._id,
    });
    if (!assignment) throw new AppError('Assignment not found', 404);

    if (body.completedQuantity > assignment.allocatedQuantity) {
      throw new AppError('Completed quantity cannot exceed allocated quantity', 400);
    }

    assignment.completedQuantity = body.completedQuantity;
    assignment.status = body.submitForVerification ? 'submitted' : 'in_progress';
    await assignment.save();

    const batch = await ProductionBatch.findOne({
      _id: assignment.batchId,
      organizationId: orgId,
    });
    if (batch) {
      batch.completedQuantity = body.completedQuantity;
      batch.status = body.submitForVerification ? 'pending_verification' : 'in_progress';
      await batch.save();

      if (body.submitForVerification) {
        await createNotification({
          organizationId: orgId,
          targetRoles: ['supervisor', 'owner'],
          type: 'assignment',
          title: 'Batch Submitted for Verification',
          message: `${artisan.name} submitted ${body.completedQuantity} units on ${batch.batchNumber}.`,
          link: '/production/tracking',
        });
      }
    }

    res.json({ assignment, batch });
  } catch (err) {
    next(err);
  }
});

// Artisan Attendance
router.get('/attendance', authenticate, requireTenant, requireRole('artisan'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const artisan = await getAuthenticatedArtisan(req.user!.id, orgId, req.user!.artisanId);
    const records = await ArtisanAttendance.find({
      organizationId: orgId,
      artisanId: artisan._id,
    })
      .sort({ date: -1 })
      .limit(30)
      .lean();
    res.json({ attendance: records });
  } catch (err) {
    next(err);
  }
});

router.post('/attendance/check-in', authenticate, requireTenant, requireRole('artisan'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const artisan = await getAuthenticatedArtisan(req.user!.id, orgId, req.user!.artisanId);
    const today = new Date().toISOString().slice(0, 10);

    const record = await ArtisanAttendance.findOneAndUpdate(
      { organizationId: orgId, artisanId: artisan._id, date: today },
      { $setOnInsert: { checkInTime: new Date(), status: 'present' } },
      { new: true, upsert: true }
    );
    res.json({ attendance: record });
  } catch (err) {
    next(err);
  }
});

router.post('/attendance/check-out', authenticate, requireTenant, requireRole('artisan'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const artisan = await getAuthenticatedArtisan(req.user!.id, orgId, req.user!.artisanId);
    const today = new Date().toISOString().slice(0, 10);

    const record = await ArtisanAttendance.findOne({
      organizationId: orgId,
      artisanId: artisan._id,
      date: today,
    });
    if (!record || !record.checkInTime) {
      throw new AppError('Please check in first before checking out', 400);
    }

    const now = new Date();
    const hours = Math.max(
      0.5,
      Number(((now.getTime() - record.checkInTime.getTime()) / 3600000).toFixed(2))
    );
    record.checkOutTime = now;
    record.hoursWorked = hours;
    record.status = hours < 4 ? 'half_day' : 'present';
    await record.save();

    res.json({ attendance: record });
  } catch (err) {
    next(err);
  }
});

// Artisan Earnings & Payment History
router.get('/earnings', authenticate, requireTenant, requireRole('artisan'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const artisan = await getAuthenticatedArtisan(req.user!.id, orgId, req.user!.artisanId);

    const [payments, verifiedBatches] = await Promise.all([
      Payment.find({
        organizationId: orgId,
        artisanId: artisan._id,
        direction: 'artisan_outbound',
      })
        .populate('batchId', 'batchNumber approvedQuantity verifiedQuantity')
        .populate('orderId', 'orderNumber')
        .sort({ createdAt: -1 })
        .lean(),
      ProductionBatch.find({
        organizationId: orgId,
        artisanId: artisan._id,
        approvedQuantity: { $gt: 0 },
      })
        .populate('productId', 'name')
        .lean(),
    ]);

    const totalEarned = payments
      .filter((p) => p.status === 'paid')
      .reduce((s, p) => s + p.amount, 0);
    const pendingAmount = payments
      .filter((p) => ['pending', 'approved'].includes(p.status))
      .reduce((s, p) => s + p.amount, 0);

    res.json({
      summary: {
        totalEarned,
        pendingAmount,
        defaultPieceRate: artisan.defaultPieceRate,
        totalApprovedUnits: artisan.totalApprovedUnits,
      },
      payments,
      verifiedBatches,
    });
  } catch (err) {
    next(err);
  }
});

// Artisan Profile, Skills, Rating History & Queries
router.get('/profile', authenticate, requireTenant, requireRole('artisan'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const artisan = await getAuthenticatedArtisan(req.user!.id, orgId, req.user!.artisanId);

    const [skills, ratingHistory, queries] = await Promise.all([
      ArtisanSkill.find({ organizationId: orgId, artisanId: artisan._id }).lean(),
      ArtisanRatingHistory.find({ organizationId: orgId, artisanId: artisan._id })
        .sort({ createdAt: -1 })
        .limit(15)
        .lean(),
      ArtisanQuery.find({ organizationId: orgId, artisanId: artisan._id })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
    ]);

    res.json({ artisan, skills, ratingHistory, queries });
  } catch (err) {
    next(err);
  }
});

router.post('/ratings/:historyId/dispute', authenticate, requireTenant, requireRole('artisan'), async (req, res, next) => {
  try {
    const schema = z.object({ disputeNote: z.string().min(5) });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;
    const artisan = await getAuthenticatedArtisan(req.user!.id, orgId, req.user!.artisanId);

    const record = await ArtisanRatingHistory.findOneAndUpdate(
      { _id: req.params.historyId, organizationId: orgId, artisanId: artisan._id },
      { disputeStatus: 'raised', disputeNote: body.disputeNote },
      { new: true }
    );
    if (!record) throw new AppError('Rating history entry not found', 404);

    await createNotification({
      organizationId: orgId,
      targetRoles: ['owner', 'supervisor'],
      type: 'rating',
      title: 'Artisan Rating Dispute Raised',
      message: `${artisan.name} raised a rating dispute: ${body.disputeNote}`,
      link: `/artisans/${artisan._id}`,
    });

    res.json({ ratingHistory: record });
  } catch (err) {
    next(err);
  }
});

router.post('/queries', authenticate, requireTenant, requireRole('artisan'), async (req, res, next) => {
  try {
    const schema = z.object({
      subject: z.string().min(3),
      message: z.string().min(5),
      batchId: z.string().nullable().optional(),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;
    const artisan = await getAuthenticatedArtisan(req.user!.id, orgId, req.user!.artisanId);

    const query = await ArtisanQuery.create({
      organizationId: orgId,
      artisanId: artisan._id,
      batchId: body.batchId || null,
      subject: body.subject,
      message: body.message,
    });

    await createNotification({
      organizationId: orgId,
      targetRoles: ['supervisor', 'owner'],
      type: 'assignment',
      title: 'Artisan Work Query',
      message: `${artisan.name}: ${body.subject}`,
      link: `/artisans/${artisan._id}`,
    });

    res.status(201).json({ query });
  } catch (err) {
    next(err);
  }
});

export default router;
