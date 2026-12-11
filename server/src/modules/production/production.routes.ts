import { Router } from 'express';
import { z } from 'zod';
import { ProductionPlan } from '../../models/ProductionPlan';
import { ProductionBatch } from '../../models/ProductionBatch';
import { ArtisanAssignment } from '../../models/ArtisanAssignment';
import { Artisan } from '../../models/Artisan';
import { Order } from '../../models/Order';
import { RawMaterial } from '../../models/RawMaterial';
import { InventoryTransaction } from '../../models/InventoryTransaction';
import { authenticate, requireRole, requireTenant } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';
import { generateSequenceCode } from '../../utils/counters';
import { recordAuditLog } from '../../utils/audit';
import { createNotification } from '../../utils/notify';
import { runInTransaction } from '../../utils/transaction';
import { resolveAllowedClusters } from '../analytics/centralAnalyticsEngine';

const router = Router();

router.get('/overview', authenticate, requireTenant, requireRole('owner', 'manager', 'cluster_head', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const allowedClusters = resolveAllowedClusters(req.user!);
    const artFilter: Record<string, unknown> = { organizationId: orgId };
    if (allowedClusters) artFilter.clusterName = { $in: allowedClusters };

    const artisans = await Artisan.find(artFilter).lean();
    const allowedArtisanIds = new Set(artisans.map((a) => String(a._id)));

    const [plans, allBatches] = await Promise.all([
      ProductionPlan.find({ organizationId: orgId })
        .populate('orderId', 'orderNumber orderType status deliveryDeadline')
        .populate('productId', 'name sku')
        .sort({ createdAt: -1 })
        .lean(),
      ProductionBatch.find({ organizationId: orgId })
        .populate('orderId', 'orderNumber orderType deliveryDeadline')
        .populate('productId', 'name sku')
        .populate('artisanId', 'name artisanCode clusterName currentRating')
        .populate('supervisorId', 'name')
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const batches = allowedClusters
      ? allBatches.filter((b) =>
          allowedArtisanIds.has(String((b.artisanId as unknown as { _id?: unknown })?._id || b.artisanId))
        )
      : allBatches;

    const now = Date.now();
    const activeBatches = batches.filter((b) =>
      ['pending', 'in_progress', 'pending_verification', 'rework_required'].includes(b.status)
    );
    const completedBatches = batches.filter((b) =>
      ['verified', 'quality_checked', 'completed'].includes(b.status)
    );
    const delayedBatches = batches.filter(
      (b) =>
        !['verified', 'quality_checked', 'completed'].includes(b.status) &&
        new Date(b.expectedCompletionDate).getTime() < now
    );

    const totalCapacity = artisans.reduce((s, a) => s + a.maxCapacity, 0);
    const committedCapacity = artisans.reduce((s, a) => s + a.currentCommittedLoad, 0);

    res.json({
      summary: {
        activeJobs: activeBatches.length,
        pendingJobs: batches.filter((b) => b.status === 'pending').length,
        completedJobs: completedBatches.length,
        delayedJobs: delayedBatches.length,
        totalCapacity,
        committedCapacity,
        availableCapacity: Math.max(0, totalCapacity - committedCapacity),
      },
      plans,
      batches,
    });
  } catch (err) {
    next(err);
  }
});

// Create direct production plan & batch (e.g. for Individual Order workflow)
router.post('/batches', authenticate, requireTenant, requireRole('owner', 'manager', 'cluster_head', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      orderId: z.string(),
      artisanId: z.string(),
      allocatedQuantity: z.coerce.number().int().min(1),
      expectedCompletionDate: z.string(),
      supervisorId: z.string().nullable().optional(),
      notes: z.string().optional().default(''),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const created = await runInTransaction(async (session) => {
      const orderQ = Order.findOne({ _id: body.orderId, organizationId: orgId });
      if (session) orderQ.session(session);
      const order = await orderQ;
      if (!order) throw new AppError('Order not found', 404);

      if (
        order.materialReservationStatus !== 'reserved' &&
        order.materialReservationStatus !== 'shortage_approved' &&
        order.materialRequirements.length > 0
      ) {
        throw new AppError(
          'Orders cannot enter production without material availability or approved shortage resolution',
          400
        );
      }

      const artQ = Artisan.findOne({ _id: body.artisanId, organizationId: orgId });
      if (session) artQ.session(session);
      const artisan = await artQ;
      if (!artisan) throw new AppError('Artisan not found', 404);
      if (artisan.availability === 'unavailable' || artisan.availability === 'suspended') {
        throw new AppError(`Artisan is ${artisan.availability}`, 400);
      }
      const availableCap = Math.max(0, artisan.maxCapacity - artisan.currentCommittedLoad);
      if (body.allocatedQuantity > availableCap) {
        throw new AppError(
          `Allocated quantity exceeds artisan available capacity (${availableCap})`,
          400
        );
      }

      const batchNumber = await generateSequenceCode(ProductionBatch, orgId, 'BATCH', 'batchNumber');
      const batchDoc = {
        organizationId: orgId,
        batchNumber,
        orderId: order._id,
        productId: order.productId,
        supervisorId: body.supervisorId || req.user!.id,
        artisanId: artisan._id,
        allocatedQuantity: body.allocatedQuantity,
        expectedCompletionDate: new Date(body.expectedCompletionDate),
        status: 'pending' as const,
        notes: body.notes,
      };

      const batch = session
        ? (await ProductionBatch.create([batchDoc], { session }))[0]
        : await ProductionBatch.create(batchDoc);

      const assignDoc = {
        organizationId: orgId,
        orderId: order._id,
        batchId: batch._id,
        artisanId: artisan._id,
        allocatedQuantity: body.allocatedQuantity,
        status: 'assigned' as const,
        allocationWeight: artisan.currentRating * availableCap,
        allocationPercentage: Number(((body.allocatedQuantity / order.quantity) * 100).toFixed(2)),
        ratingSnapshot: artisan.currentRating,
        capacitySnapshot: availableCap,
        algorithmVersion: 'direct-assignment',
        expectedCompletionDate: new Date(body.expectedCompletionDate),
      };
      if (session) await ArtisanAssignment.create([assignDoc], { session });
      else await ArtisanAssignment.create(assignDoc);

      artisan.currentCommittedLoad += body.allocatedQuantity;
      artisan.totalAssignedUnits += body.allocatedQuantity;
      await artisan.save(session ? { session } : undefined);

      order.status = 'in_production';
      await order.save(session ? { session } : undefined);

      await createNotification({
        organizationId: orgId,
        userId: artisan.userId,
        targetRoles: ['artisan'],
        type: 'assignment',
        title: 'New Production Assignment',
        message: `${batchNumber} (${body.allocatedQuantity} units) assigned for ${order.orderNumber}.`,
        link: '/artisan/tasks',
        session,
      });

      return batch;
    });

    res.status(201).json({ batch: created });
  } catch (err) {
    next(err);
  }
});

// Supervisor verifies completed production quantity
router.post('/batches/:id/verify', authenticate, requireTenant, requireRole('owner', 'manager', 'cluster_head', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      verifiedQuantity: z.coerce.number().int().min(0),
      delayReason: z
        .enum(['none', 'material_shortage', 'customer_change', 'artisan_delay', 'equipment', 'other'])
        .optional(),
      delayNotes: z.string().optional(),
      notes: z.string().optional(),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const batch = await runInTransaction(async (session) => {
      const bQ = ProductionBatch.findOne({ _id: req.params.id, organizationId: orgId });
      if (session) bQ.session(session);
      const doc = await bQ;
      if (!doc) throw new AppError('Production batch not found', 404);

      if (body.verifiedQuantity > doc.allocatedQuantity) {
        throw new AppError('Verified quantity cannot exceed allocated batch quantity', 400);
      }

      const prevVerified = doc.verifiedQuantity;
      doc.verifiedQuantity = body.verifiedQuantity;
      if (doc.completedQuantity < body.verifiedQuantity) {
        doc.completedQuantity = body.verifiedQuantity;
      }
      doc.verifiedBy = req.user!.id as unknown as typeof doc.verifiedBy;
      doc.verifiedAt = new Date();
      doc.actualCompletionDate = doc.actualCompletionDate || new Date();
      doc.status = 'verified';
      if (body.delayReason) doc.delayReason = body.delayReason;
      if (body.delayNotes !== undefined) doc.delayNotes = body.delayNotes;
      if (body.notes !== undefined) doc.notes = body.notes;
      await doc.save(session ? { session } : undefined);

      // Update assignment
      const aQ = ArtisanAssignment.findOne({ batchId: doc._id, organizationId: orgId });
      if (session) aQ.session(session);
      const assignment = await aQ;
      if (assignment) {
        assignment.verifiedQuantity = body.verifiedQuantity;
        assignment.completedQuantity = Math.max(assignment.completedQuantity, body.verifiedQuantity);
        assignment.status = 'verified';
        await assignment.save(session ? { session } : undefined);
      }

      // Sync Order producedQuantity
      const allBatchesQ = ProductionBatch.find({ orderId: doc.orderId, organizationId: orgId });
      if (session) allBatchesQ.session(session);
      const allBatches = await allBatchesQ.lean();
      const totalProduced = allBatches.reduce(
        (s, b) => s + (String(b._id) === String(doc._id) ? doc.verifiedQuantity : b.verifiedQuantity || b.completedQuantity),
        0
      );

      const ordQ = Order.findById(doc.orderId);
      if (session) ordQ.session(session);
      const order = await ordQ;
      if (order) {
        order.producedQuantity = totalProduced;
        if (totalProduced >= order.quantity && order.status === 'in_production') {
          order.status = 'quality_check';
        }
        await order.save(session ? { session } : undefined);
      }

      await recordAuditLog({
        organizationId: orgId,
        actorId: req.user!.id,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        action: 'BATCH_PRODUCTION_VERIFIED',
        entityType: 'ProductionBatch',
        entityId: String(doc._id),
        summary: `Verified ${body.verifiedQuantity} units on ${doc.batchNumber}`,
        previousState: { verifiedQuantity: prevVerified },
        newState: { verifiedQuantity: doc.verifiedQuantity },
        session,
      });

      return doc;
    });

    res.json({ batch });
  } catch (err) {
    next(err);
  }
});

// Supervisor updates progress or reports delay on a batch
router.patch('/batches/:id/progress', authenticate, requireTenant, requireRole('owner', 'manager', 'cluster_head', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      completedQuantity: z.coerce.number().int().min(0).optional(),
      status: z
        .enum([
          'pending',
          'in_progress',
          'pending_verification',
          'verified',
          'quality_checked',
          'rework_required',
          'completed',
        ])
        .optional(),
      delayReason: z
        .enum(['none', 'material_shortage', 'customer_change', 'artisan_delay', 'equipment', 'other'])
        .optional(),
      delayNotes: z.string().optional(),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const batch = await ProductionBatch.findOne({ _id: req.params.id, organizationId: orgId });
    if (!batch) throw new AppError('Batch not found', 404);

    if (body.completedQuantity !== undefined) {
      if (body.completedQuantity > batch.allocatedQuantity) {
        throw new AppError('Completed quantity cannot exceed allocated quantity', 400);
      }
      batch.completedQuantity = body.completedQuantity;
    }
    if (body.status) batch.status = body.status;
    if (body.delayReason) {
      batch.delayReason = body.delayReason;
      if (body.delayReason !== 'none') {
        await createNotification({
          organizationId: orgId,
          targetRoles: ['owner', 'supervisor'],
          type: 'delay',
          title: 'Production Delay Recorded',
          message: `${batch.batchNumber} flagged delay (${body.delayReason}).`,
          link: '/production/tracking',
        });
      }
    }
    if (body.delayNotes !== undefined) batch.delayNotes = body.delayNotes;
    await batch.save();

    res.json({ batch });
  } catch (err) {
    next(err);
  }
});

// Record material consumption on a batch (consumes reserved stock first, then available)
router.post('/batches/:id/consume-material', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      rawMaterialId: z.string(),
      quantity: z.coerce.number().positive(),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const batch = await runInTransaction(async (session) => {
      const bQ = ProductionBatch.findOne({ _id: req.params.id, organizationId: orgId });
      if (session) bQ.session(session);
      const doc = await bQ;
      if (!doc) throw new AppError('Batch not found', 404);

      const mQ = RawMaterial.findOne({ _id: body.rawMaterialId, organizationId: orgId });
      if (session) mQ.session(session);
      const mat = await mQ;
      if (!mat) throw new AppError('Raw material not found', 404);

      const prevAvail = mat.availableQuantity;
      const prevRes = mat.reservedQuantity;

      const fromReserved = Math.min(mat.reservedQuantity, body.quantity);
      const remainingToConsume = Number((body.quantity - fromReserved).toFixed(2));
      if (remainingToConsume > mat.availableQuantity) {
        throw new AppError(
          `Insufficient stock to consume ${body.quantity} ${mat.unit} of ${mat.name}`,
          400
        );
      }

      mat.reservedQuantity = Number((mat.reservedQuantity - fromReserved).toFixed(2));
      mat.availableQuantity = Number((mat.availableQuantity - remainingToConsume).toFixed(2));
      await mat.save(session ? { session } : undefined);

      doc.materialConsumed.push({
        rawMaterialId: mat._id,
        materialName: mat.name,
        quantity: body.quantity,
        unit: mat.unit,
        recordedAt: new Date(),
      });
      await doc.save(session ? { session } : undefined);

      const txDoc = {
        organizationId: orgId,
        rawMaterialId: mat._id,
        type: 'consume' as const,
        quantity: body.quantity,
        previousAvailable: prevAvail,
        newAvailable: mat.availableQuantity,
        previousReserved: prevRes,
        newReserved: mat.reservedQuantity,
        referenceType: 'batch' as const,
        referenceId: doc.batchNumber,
        notes: `Consumed in ${doc.batchNumber}`,
        performedBy: req.user!.id,
      };
      if (session) await InventoryTransaction.create([txDoc], { session });
      else await InventoryTransaction.create(txDoc);

      return doc;
    });

    res.json({ batch });
  } catch (err) {
    next(err);
  }
});

export default router;
