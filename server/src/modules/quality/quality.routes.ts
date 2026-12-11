import { Router } from 'express';
import { z } from 'zod';
import { QualityInspection } from '../../models/QualityInspection';
import { ProductionBatch } from '../../models/ProductionBatch';
import { ArtisanAssignment } from '../../models/ArtisanAssignment';
import { Artisan } from '../../models/Artisan';
import { Order } from '../../models/Order';
import { authenticate, requireRole, requireTenant } from '../../middleware/auth';
import { upload } from '../../middleware/upload';
import { AppError } from '../../middleware/errorHandler';
import { generateSequenceCode } from '../../utils/counters';
import { recordAuditLog } from '../../utils/audit';
import { createNotification } from '../../utils/notify';
import { runInTransaction } from '../../utils/transaction';
import { recalculateArtisanRating } from '../ratings/ratingEngine';
import { resolveAllowedClusters } from '../analytics/centralAnalyticsEngine';

const router = Router();

const inspectionSchema = z.object({
  batchId: z.string(),
  inspectedQuantity: z.coerce.number().int().min(1),
  approvedQuantity: z.coerce.number().int().min(0),
  rejectedQuantity: z.coerce.number().int().min(0),
  checklist: z
    .array(
      z.object({
        item: z.string(),
        passed: z.boolean(),
        notes: z.string().optional().default(''),
      })
    )
    .default([
      { item: 'Dimensions & Finish Tolerance', passed: true, notes: '' },
      { item: 'Material Integrity & Stitching/Joinery', passed: true, notes: '' },
      { item: 'Packaging & Labeling Readiness', passed: true, notes: '' },
    ]),
  defectCategory: z.string().default('None'),
  defectSeverity: z.enum(['none', 'minor', 'major', 'critical']).default('none'),
  reworkRequired: z.boolean().default(false),
  reworkAssignedTo: z.string().nullable().optional(),
  photos: z.array(z.string()).default([]),
  finalDecision: z.enum(['approved', 'partial_rework', 'rejected']),
  supervisorFeedbackScore: z.coerce.number().min(0).max(100).default(90),
  notes: z.string().optional().default(''),
});

router.get('/', authenticate, requireTenant, requireRole('owner', 'manager', 'cluster_head', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const allowedClusters = resolveAllowedClusters(req.user!);

    let inspFilter: Record<string, unknown> = { organizationId: orgId };
    if (allowedClusters) {
      const clusterArtisans = await Artisan.find({
        organizationId: orgId,
        clusterName: { $in: allowedClusters },
      })
        .select('_id')
        .lean();
      inspFilter.artisanId = { $in: clusterArtisans.map((a) => a._id) };
    }

    const inspections = await QualityInspection.find(inspFilter)
      .populate('orderId', 'orderNumber orderType')
      .populate('batchId', 'batchNumber allocatedQuantity verifiedQuantity')
      .populate('artisanId', 'name artisanCode')
      .populate('inspectorId', 'name')
      .sort({ createdAt: -1 })
      .lean();

    const totalInspected = inspections.reduce((s, i) => s + i.inspectedQuantity, 0);
    const totalApproved = inspections.reduce((s, i) => s + i.approvedQuantity, 0);
    const totalRejected = inspections.reduce((s, i) => s + i.rejectedQuantity, 0);
    const overallAcceptanceRate =
      totalInspected > 0 ? Number(((totalApproved / totalInspected) * 100).toFixed(2)) : 100;

    res.json({
      summary: {
        totalInspections: inspections.length,
        totalInspected,
        totalApproved,
        totalRejected,
        overallAcceptanceRate,
        reworkOpenCount: inspections.filter(
          (i) => i.reworkRequired && i.reworkStatus !== 'completed'
        ).length,
      },
      inspections,
    });
  } catch (err) {
    next(err);
  }
});

// Upload photo for quality inspection
router.post('/upload-photo', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), upload.single('photo'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'No photo uploaded' });
    return;
  }
  res.status(201).json({ url: `/uploads/${req.file.filename}` });
});

router.post('/', authenticate, requireTenant, requireRole('owner', 'manager', 'cluster_head', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const body = inspectionSchema.parse(req.body);
    const orgId = req.user!.organizationId!;

    if (body.approvedQuantity + body.rejectedQuantity !== body.inspectedQuantity) {
      throw new AppError(
        'Approved quantity + Rejected quantity must equal Inspected quantity',
        400
      );
    }

    const result = await runInTransaction(async (session) => {
      const bQ = ProductionBatch.findOne({ _id: body.batchId, organizationId: orgId });
      if (session) bQ.session(session);
      const batch = await bQ;
      if (!batch) throw new AppError('Production batch not found', 404);

      if (body.inspectedQuantity > batch.allocatedQuantity) {
        throw new AppError('Inspected quantity cannot exceed batch allocated quantity', 400);
      }

      const acceptanceRate = Number(
        ((body.approvedQuantity / body.inspectedQuantity) * 100).toFixed(2)
      );
      const inspectionNumber = await generateSequenceCode(
        QualityInspection,
        orgId,
        'INSP',
        'inspectionNumber'
      );

      const inspDoc = {
        organizationId: orgId,
        inspectionNumber,
        orderId: batch.orderId,
        batchId: batch._id,
        inspectorId: req.user!.id,
        artisanId: batch.artisanId,
        inspectedQuantity: body.inspectedQuantity,
        approvedQuantity: body.approvedQuantity,
        rejectedQuantity: body.rejectedQuantity,
        acceptanceRate,
        checklist: body.checklist,
        defectCategory: body.defectCategory,
        defectSeverity: body.defectSeverity,
        reworkRequired: body.reworkRequired || body.finalDecision === 'partial_rework',
        reworkStatus:
          body.reworkRequired || body.finalDecision === 'partial_rework'
            ? ('assigned' as const)
            : ('none' as const),
        reworkAssignedTo: body.reworkAssignedTo || batch.artisanId,
        photos: body.photos,
        finalDecision: body.finalDecision,
        supervisorFeedbackScore: body.supervisorFeedbackScore,
        notes: body.notes,
      };

      const inspection = session
        ? (await QualityInspection.create([inspDoc], { session }))[0]
        : await QualityInspection.create(inspDoc);

      // Update batch strictly separating approved vs rejected quantities
      batch.approvedQuantity = body.approvedQuantity;
      batch.rejectedQuantity = body.rejectedQuantity;
      batch.verifiedQuantity = Math.max(batch.verifiedQuantity, body.inspectedQuantity);
      batch.actualCompletionDate = batch.actualCompletionDate || new Date();
      batch.qualityStatus =
        body.finalDecision === 'approved'
          ? 'passed'
          : body.finalDecision === 'partial_rework'
            ? 'partial'
            : 'failed';
      batch.status =
        body.finalDecision === 'approved'
          ? 'completed'
          : body.finalDecision === 'partial_rework'
            ? 'rework_required'
            : 'quality_checked';
      await batch.save(session ? { session } : undefined);

      // Release artisan committed load upon batch completion/check
      const artQ = Artisan.findById(batch.artisanId);
      if (session) artQ.session(session);
      const artisan = await artQ;
      if (artisan) {
        artisan.currentCommittedLoad = Math.max(
          0,
          artisan.currentCommittedLoad - batch.allocatedQuantity
        );
        if (artisan.availability === 'busy' && artisan.currentCommittedLoad < artisan.maxCapacity) {
          artisan.availability = 'available';
        }
        await artisan.save(session ? { session } : undefined);
      }

      // Sync Assignment
      const assignQ = ArtisanAssignment.findOne({ batchId: batch._id, organizationId: orgId });
      if (session) assignQ.session(session);
      const assignment = await assignQ;
      if (assignment) {
        assignment.approvedQuantity = body.approvedQuantity;
        assignment.rejectedQuantity = body.rejectedQuantity;
        assignment.verifiedQuantity = Math.max(assignment.verifiedQuantity, body.inspectedQuantity);
        assignment.status = body.finalDecision === 'approved' ? 'completed' : 'verified';
        assignment.completedAt = new Date();
        await assignment.save(session ? { session } : undefined);
      }

      // Sync Order approvedQuantity & rejectedQuantity across all batches
      const allBatchesQ = ProductionBatch.find({ orderId: batch.orderId, organizationId: orgId });
      if (session) allBatchesQ.session(session);
      const allBatches = await allBatchesQ.lean();

      let sumApproved = 0;
      let sumRejected = 0;
      for (const b of allBatches) {
        if (String(b._id) === String(batch._id)) {
          sumApproved += batch.approvedQuantity;
          sumRejected += batch.rejectedQuantity;
        } else {
          sumApproved += b.approvedQuantity;
          sumRejected += b.rejectedQuantity;
        }
      }

      const ordQ = Order.findById(batch.orderId);
      if (session) ordQ.session(session);
      const order = await ordQ;
      if (order) {
        order.approvedQuantity = sumApproved;
        order.rejectedQuantity = sumRejected;
        if (
          sumApproved > 0 &&
          ['in_production', 'quality_check'].includes(order.status) &&
          allBatches.every((b) =>
            String(b._id) === String(batch._id)
              ? batch.status === 'completed' || batch.status === 'quality_checked'
              : ['completed', 'quality_checked'].includes(b.status)
          )
        ) {
          order.status = 'ready_for_dispatch';
        }
        await order.save(session ? { session } : undefined);
      }

      if (body.rejectedQuantity > 0) {
        await createNotification({
          organizationId: orgId,
          targetRoles: ['owner', 'supervisor'],
          type: 'quality_rejection',
          title: 'Quality Rejection Recorded',
          message: `${inspectionNumber} on ${batch.batchNumber}: ${body.rejectedQuantity} units rejected (${body.defectCategory}).`,
          link: '/quality/defects',
          session,
        });

        if (artisan?.userId) {
          await createNotification({
            organizationId: orgId,
            userId: artisan.userId,
            targetRoles: ['artisan'],
            type: 'quality_rejection',
            title: body.reworkRequired ? 'Quality Rework Required' : 'Quality Inspection Update',
            message: `${inspectionNumber} on ${batch.batchNumber}: ${body.approvedQuantity} approved, ${body.rejectedQuantity} rejected (${body.defectCategory}).`,
            link: '/artisan/tasks',
            session,
          });
        }
      }

      await recordAuditLog({
        organizationId: orgId,
        actorId: req.user!.id,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        action: 'QUALITY_INSPECTION_RECORDED',
        entityType: 'QualityInspection',
        entityId: String(inspection._id),
        summary: `${inspectionNumber} on ${batch.batchNumber}: ${body.approvedQuantity} approved, ${body.rejectedQuantity} rejected (${acceptanceRate}%)`,
        session,
      });

      // Dynamically recalculate artisan performance rating from verified quality & production records
      const updatedRating = await recalculateArtisanRating({
        organizationId: orgId,
        artisanId: batch.artisanId,
        triggerBatchId: batch._id,
        actorId: req.user!.id,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        reason: `Quality inspection ${inspectionNumber} (${acceptanceRate}% acceptance)`,
        session,
      });

      return { inspection, batch, updatedRating };
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/rework', authenticate, requireTenant, requireRole('owner', 'manager', 'cluster_head', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      reworkStatus: z.enum(['assigned', 'in_progress', 'completed']),
      reworkedApprovedUnits: z.coerce.number().int().min(0).optional(),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const insp = await QualityInspection.findOne({ _id: req.params.id, organizationId: orgId });
    if (!insp) throw new AppError('Inspection not found', 404);

    insp.reworkStatus = body.reworkStatus;
    if (body.reworkStatus === 'completed' && body.reworkedApprovedUnits && body.reworkedApprovedUnits > 0) {
      const recoverable = Math.min(insp.rejectedQuantity, body.reworkedApprovedUnits);
      insp.approvedQuantity += recoverable;
      insp.rejectedQuantity -= recoverable;
      insp.acceptanceRate = Number(((insp.approvedQuantity / insp.inspectedQuantity) * 100).toFixed(2));
      insp.finalDecision = insp.rejectedQuantity === 0 ? 'approved' : 'partial_rework';

      const batch = await ProductionBatch.findById(insp.batchId);
      if (batch) {
        batch.approvedQuantity += recoverable;
        batch.rejectedQuantity = Math.max(0, batch.rejectedQuantity - recoverable);
        batch.status = 'completed';
        batch.qualityStatus = batch.rejectedQuantity === 0 ? 'passed' : 'partial';
        await batch.save();
      }
      const order = await Order.findById(insp.orderId);
      if (order) {
        order.approvedQuantity += recoverable;
        order.rejectedQuantity = Math.max(0, order.rejectedQuantity - recoverable);
        await order.save();
      }
    }
    await insp.save();

    res.json({ inspection: insp });
  } catch (err) {
    next(err);
  }
});

export default router;
