import { Router } from 'express';
import { z } from 'zod';
import { Order } from '../../models/Order';
import { Product } from '../../models/Product';
import { Artisan } from '../../models/Artisan';
import { ProductionPlan } from '../../models/ProductionPlan';
import { ProductionBatch } from '../../models/ProductionBatch';
import { ArtisanAssignment } from '../../models/ArtisanAssignment';
import { User } from '../../models/User';
import { authenticate, requireRole, requireTenant } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';
import { generateSequenceCode } from '../../utils/counters';
import { recordAuditLog } from '../../utils/audit';
import { createNotification } from '../../utils/notify';
import { runInTransaction } from '../../utils/transaction';
import {
  ALLOCATION_ALGORITHM_VERSION,
  generateBulkAllocationPreview,
} from './allocationEngine';

const router = Router();

const previewSchema = z.object({
  orderId: z.string(),
  manualOverrides: z
    .array(
      z.object({
        artisanId: z.string(),
        quantity: z.coerce.number().int().min(0),
        locked: z.boolean().optional(),
      })
    )
    .optional()
    .default([]),
});

const approveSchema = z.object({
  orderId: z.string(),
  supervisorId: z.string().optional().nullable(),
  notes: z.string().optional().default(''),
  allocations: z
    .array(
      z.object({
        artisanId: z.string(),
        quantity: z.coerce.number().int().min(0),
        isManualOverride: z.boolean().default(false),
        overrideReason: z.string().optional().default(''),
      })
    )
    .min(1),
});

// Preview & Recalculate Rating-Based Bulk Order Distribution
router.post('/preview', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const body = previewSchema.parse(req.body);
    const result = await generateBulkAllocationPreview({
      organizationId: req.user!.organizationId!,
      orderId: body.orderId,
      manualOverrides: body.manualOverrides,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Approve Allocation: Enforce all constraints, snapshot ratings, create Plan + Batches + Assignments
router.post('/approve', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const body = approveSchema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const result = await runInTransaction(async (session) => {
      const orderQuery = Order.findOne({ _id: body.orderId, organizationId: orgId });
      if (session) orderQuery.session(session);
      const order = await orderQuery;
      if (!order) throw new AppError('Order not found', 404);

      if (
        order.materialReservationStatus !== 'reserved' &&
        order.materialReservationStatus !== 'shortage_approved' &&
        order.materialRequirements.length > 0
      ) {
        throw new AppError(
          'Cannot approve production allocation while raw material shortage is unresolved',
          400
        );
      }

      const productQuery = Product.findById(order.productId);
      if (session) productQuery.session(session);
      const product = await productQuery.lean();
      if (!product) throw new AppError('Product not found', 404);

      const nonZero = body.allocations.filter((a) => a.quantity > 0);
      const totalAllocated = nonZero.reduce((sum, a) => sum + a.quantity, 0);

      // Business Rule 9: Allocation must preserve total order quantity
      if (totalAllocated !== order.quantity) {
        throw new AppError(
          `Total allocated quantity (${totalAllocated}) must equal order quantity (${order.quantity})`,
          400
        );
      }

      // Resolve default supervisor if none passed
      let supervisorId = body.supervisorId || null;
      if (!supervisorId) {
        const supQuery = User.findOne({ organizationId: orgId, role: 'supervisor', status: 'active' });
        if (session) supQuery.session(session);
        const sup = await supQuery.lean();
        supervisorId = sup ? String(sup._id) : null;
      }

      const planNumber = await generateSequenceCode(
        ProductionPlan,
        orgId,
        'PLAN',
        'planNumber',
        session
      );
      const planPayload = {
        organizationId: orgId,
        planNumber,
        orderId: order._id,
        productId: order.productId,
        totalQuantity: order.quantity,
        deadline: order.deliveryDeadline,
        requiredSkills: product.requiredSkills || [],
        status: 'allocated' as const,
        capacityStatus: 'sufficient' as const,
        totalAvailableCapacity: 0,
        algorithmVersion: ALLOCATION_ALGORITHM_VERSION,
        notes: body.notes,
        createdBy: req.user!.id,
        approvedBy: req.user!.id,
        approvedAt: new Date(),
      };

      const plan = session
        ? (await ProductionPlan.create([planPayload], { session }))[0]
        : await ProductionPlan.create(planPayload);

      const createdBatches = [];
      const createdAssignments = [];
      let totalCapacitySeen = 0;

      for (const alloc of nonZero) {
        const artQuery = Artisan.findOne({ _id: alloc.artisanId, organizationId: orgId });
        if (session) artQuery.session(session);
        const artisan = await artQuery;
        if (!artisan) {
          throw new AppError(`Artisan ${alloc.artisanId} not found in organization`, 404);
        }

        if (artisan.availability === 'unavailable' || artisan.availability === 'suspended') {
          throw new AppError(`Artisan ${artisan.name} is ${artisan.availability} and cannot receive work`, 400);
        }

        const availableCapacity = Math.max(0, artisan.maxCapacity - artisan.currentCommittedLoad);
        totalCapacitySeen += availableCapacity;

        // Business Rule 6: Production allocation cannot exceed artisan capacity
        if (alloc.quantity > availableCapacity) {
          throw new AppError(
            `Allocation (${alloc.quantity}) exceeds ${artisan.name}'s available capacity (${availableCapacity})`,
            400
          );
        }

        const batchNumber = await generateSequenceCode(
          ProductionBatch,
          orgId,
          'BATCH',
          'batchNumber',
          session
        );
        const batchPayload = {
          organizationId: orgId,
          batchNumber,
          orderId: order._id,
          productionPlanId: plan._id,
          productId: order.productId,
          supervisorId,
          artisanId: artisan._id,
          allocatedQuantity: alloc.quantity,
          expectedCompletionDate: order.deliveryDeadline,
          status: 'pending' as const,
          qualityStatus: 'pending' as const,
        };
        const batch = session
          ? (await ProductionBatch.create([batchPayload], { session }))[0]
          : await ProductionBatch.create(batchPayload);

        const weight = Number((artisan.currentRating * availableCapacity).toFixed(2));
        const pct = Number(((alloc.quantity / order.quantity) * 100).toFixed(2));

        const assignPayload = {
          organizationId: orgId,
          orderId: order._id,
          productionPlanId: plan._id,
          batchId: batch._id,
          artisanId: artisan._id,
          requiredSkills: product.requiredSkills || [],
          allocatedQuantity: alloc.quantity,
          status: 'assigned' as const,
          allocationWeight: weight,
          allocationPercentage: pct,
          ratingSnapshot: artisan.currentRating,
          capacitySnapshot: availableCapacity,
          algorithmVersion: ALLOCATION_ALGORITHM_VERSION,
          isManualOverride: alloc.isManualOverride,
          overrideReason: alloc.overrideReason,
          expectedCompletionDate: order.deliveryDeadline,
        };

        const assignment = session
          ? (await ArtisanAssignment.create([assignPayload], { session }))[0]
          : await ArtisanAssignment.create(assignPayload);

        artisan.currentCommittedLoad += alloc.quantity;
        artisan.totalAssignedUnits += alloc.quantity;
        if (artisan.currentCommittedLoad >= artisan.maxCapacity) {
          artisan.availability = 'busy';
        }
        await artisan.save(session ? { session } : undefined);

        await createNotification({
          organizationId: orgId,
          userId: artisan.userId,
          targetRoles: ['artisan'],
          type: 'assignment',
          title: 'New Production Batch Assigned',
          message: `You have been allocated ${alloc.quantity} units of ${product.name} (${batchNumber}) for ${order.orderNumber}.`,
          link: '/artisan/tasks',
          session,
        });

        createdBatches.push(batch);
        createdAssignments.push(assignment);
      }

      plan.totalAvailableCapacity = totalCapacitySeen;
      plan.status = 'active';
      await plan.save(session ? { session } : undefined);

      order.status = 'in_production';
      await order.save(session ? { session } : undefined);

      await recordAuditLog({
        organizationId: orgId,
        actorId: req.user!.id,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        action: 'BULK_ALLOCATION_APPROVED',
        entityType: 'ProductionPlan',
        entityId: String(plan._id),
        summary: `Approved allocation ${planNumber} for ${order.orderNumber} across ${createdBatches.length} batches (${order.quantity} units)`,
        newState: {
          algorithmVersion: ALLOCATION_ALGORITHM_VERSION,
          allocations: nonZero,
        },
        session,
      });

      return { plan, batches: createdBatches, assignments: createdAssignments, order };
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/reject', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({ orderId: z.string(), reason: z.string().min(3) });
    const body = schema.parse(req.body);
    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'BULK_ALLOCATION_REJECTED',
      entityType: 'Order',
      entityId: body.orderId,
      summary: `Rejected allocation draft for order ${body.orderId}: ${body.reason}`,
    });
    res.json({ message: 'Allocation proposal rejected and logged' });
  } catch (err) {
    next(err);
  }
});

export default router;
