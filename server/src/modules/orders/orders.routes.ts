import { Router } from 'express';
import { z } from 'zod';
import { Order } from '../../models/Order';
import { Customer } from '../../models/Customer';
import { Product } from '../../models/Product';
import { RawMaterial } from '../../models/RawMaterial';
import { InventoryTransaction } from '../../models/InventoryTransaction';
import { ProductionBatch } from '../../models/ProductionBatch';
import { ArtisanAssignment } from '../../models/ArtisanAssignment';
import { QualityInspection } from '../../models/QualityInspection';
import { Shipment } from '../../models/Shipment';
import { Payment } from '../../models/Payment';
import { authenticate, requireRole, requireTenant } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';
import { generateSequenceCode } from '../../utils/counters';
import { recordAuditLog } from '../../utils/audit';
import { createNotification } from '../../utils/notify';
import { runInTransaction } from '../../utils/transaction';

const router = Router();

const createOrderSchema = z.object({
  orderType: z.enum(['individual', 'bulk']),
  customerId: z.string(),
  productId: z.string(),
  quantity: z.coerce.number().int().min(1),
  unitPrice: z.coerce.number().min(0).optional(),
  deliveryDeadline: z.string(),
  deliveryLocation: z.string().min(2),
  specifications: z.string().optional().default(''),
  qualityRequirements: z.string().optional().default(''),
  packagingRequirements: z.string().optional().default(''),
  paymentTerms: z.string().optional().default('Net 15'),
  advancePaymentRequired: z.coerce.number().min(0).default(0),
  specialInstructions: z.string().optional().default(''),
  contractAttachments: z.array(z.string()).default([]),
});

router.get('/', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const filter: Record<string, unknown> = { organizationId: req.user!.organizationId };
    if (req.query.orderType && req.query.orderType !== 'all') {
      filter.orderType = req.query.orderType;
    }
    if (req.query.status && req.query.status !== 'all') {
      filter.status = req.query.status;
    }

    const orders = await Order.find(filter)
      .populate('customerId', 'name type phone city')
      .populate('productId', 'name sku requiredSkills unitPrice')
      .sort({ createdAt: -1 })
      .lean();

    res.json({ orders });
  } catch (err) {
    next(err);
  }
});

router.post('/', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const body = createOrderSchema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const [customer, product] = await Promise.all([
      Customer.findOne({ _id: body.customerId, organizationId: orgId }).lean(),
      Product.findOne({ _id: body.productId, organizationId: orgId }).lean(),
    ]);
    if (!customer) throw new AppError('Customer not found', 404);
    if (!product) throw new AppError('Product not found', 404);

    const prefix = body.orderType === 'bulk' ? 'BO' : 'ORD';
    const orderNumber = await generateSequenceCode(Order, orgId, prefix, 'orderNumber');
    const unitPrice = body.unitPrice ?? product.unitPrice;
    const totalAmount = unitPrice * body.quantity;

    const materialRequirements = (product.billOfMaterials || []).map((bom) => ({
      rawMaterialId: bom.rawMaterialId,
      materialName: bom.materialName,
      unit: bom.unit,
      requiredQuantity: Number((bom.quantityPerUnit * body.quantity).toFixed(2)),
      reservedQuantity: 0,
      shortageQuantity: 0,
    }));

    const order = await Order.create({
      organizationId: orgId,
      orderNumber,
      orderType: body.orderType,
      customerId: customer._id,
      customerCategory: customer.type,
      productId: product._id,
      quantity: body.quantity,
      unitPrice,
      totalAmount,
      specifications: body.specifications,
      deliveryDeadline: new Date(body.deliveryDeadline),
      deliveryLocation: body.deliveryLocation,
      qualityRequirements: body.qualityRequirements,
      packagingRequirements: body.packagingRequirements,
      paymentTerms: body.paymentTerms,
      advancePaymentRequired: body.advancePaymentRequired,
      specialInstructions: body.specialInstructions,
      contractAttachments: body.contractAttachments,
      status: 'draft',
      materialReservationStatus: 'pending',
      materialRequirements,
      createdBy: req.user!.id,
    });

    await createNotification({
      organizationId: orgId,
      targetRoles: ['owner', 'supervisor'],
      type: body.orderType === 'bulk' ? 'bulk_order' : 'order_confirmed',
      title: body.orderType === 'bulk' ? 'New Enterprise Bulk Order' : 'New Individual Order',
      message: `${orderNumber} created for ${customer.name} (${body.quantity} units of ${product.name}).`,
      link: `/orders/${order._id}`,
    });

    await recordAuditLog({
      organizationId: orgId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'ORDER_CREATED',
      entityType: 'Order',
      entityId: String(order._id),
      summary: `Created ${body.orderType} order ${orderNumber} for ${body.quantity} units`,
    });

    res.status(201).json({ order });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const order = await Order.findOne({ _id: req.params.id, organizationId: orgId })
      .populate('customerId')
      .populate('productId')
      .populate('quotationId')
      .lean();

    if (!order) throw new AppError('Order not found', 404);

    const [batches, assignments, inspections, shipments, payments] = await Promise.all([
      ProductionBatch.find({ organizationId: orgId, orderId: order._id })
        .populate('artisanId', 'name artisanCode currentRating clusterName')
        .populate('supervisorId', 'name')
        .sort({ createdAt: 1 })
        .lean(),
      ArtisanAssignment.find({ organizationId: orgId, orderId: order._id })
        .populate('artisanId', 'name artisanCode currentRating clusterName')
        .lean(),
      QualityInspection.find({ organizationId: orgId, orderId: order._id })
        .populate('inspectorId', 'name')
        .lean(),
      Shipment.find({ organizationId: orgId, orderId: order._id }).sort({ createdAt: -1 }).lean(),
      Payment.find({ organizationId: orgId, orderId: order._id }).sort({ createdAt: -1 }).lean(),
    ]);

    res.json({
      order,
      batches,
      assignments,
      inspections,
      shipments,
      payments,
    });
  } catch (err) {
    next(err);
  }
});

// Confirm order + Check inventory + Reserve available raw materials atomically
router.post('/:id/confirm', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;

    const result = await runInTransaction(async (session) => {
      const orderQuery = Order.findOne({ _id: req.params.id, organizationId: orgId });
      if (session) orderQuery.session(session);
      const order = await orderQuery;
      if (!order) throw new AppError('Order not found', 404);

      if (order.status !== 'draft' && order.status !== 'awaiting_materials') {
        throw new AppError(`Order in status "${order.status}" cannot be confirmed again`, 400);
      }

      const prodQuery = Product.findById(order.productId);
      if (session) prodQuery.session(session);
      const product = await prodQuery.lean();
      if (!product) throw new AppError('Product not found', 404);

      let hasShortage = false;
      const updatedRequirements = [];

      for (const bom of product.billOfMaterials || []) {
        const totalRequired = Number((bom.quantityPerUnit * order.quantity).toFixed(2));
        const existingReq = order.materialRequirements.find(
          (r) => String(r.rawMaterialId) === String(bom.rawMaterialId)
        );
        const alreadyReserved = existingReq?.reservedQuantity || 0;
        const stillNeeded = Math.max(0, Number((totalRequired - alreadyReserved).toFixed(2)));

        const matQuery = RawMaterial.findOne({ _id: bom.rawMaterialId, organizationId: orgId });
        if (session) matQuery.session(session);
        const mat = await matQuery;

        if (!mat) {
          hasShortage = true;
          updatedRequirements.push({
            rawMaterialId: bom.rawMaterialId,
            materialName: bom.materialName,
            unit: bom.unit,
            requiredQuantity: totalRequired,
            reservedQuantity: alreadyReserved,
            shortageQuantity: stillNeeded,
          });
          continue;
        }

        const canReserveNow = Math.min(mat.availableQuantity, stillNeeded);
        if (canReserveNow > 0) {
          const prevAvail = mat.availableQuantity;
          const prevRes = mat.reservedQuantity;
          mat.availableQuantity = Number((mat.availableQuantity - canReserveNow).toFixed(2));
          mat.reservedQuantity = Number((mat.reservedQuantity + canReserveNow).toFixed(2));
          await mat.save(session ? { session } : undefined);

          const txDoc = {
            organizationId: orgId,
            rawMaterialId: mat._id,
            type: 'reserve' as const,
            quantity: canReserveNow,
            previousAvailable: prevAvail,
            newAvailable: mat.availableQuantity,
            previousReserved: prevRes,
            newReserved: mat.reservedQuantity,
            referenceType: 'order' as const,
            referenceId: order.orderNumber,
            notes: `Reserved for ${order.orderNumber}`,
            performedBy: req.user!.id,
          };
          if (session) await InventoryTransaction.create([txDoc], { session });
          else await InventoryTransaction.create(txDoc);
        }

        const totalReserved = Number((alreadyReserved + canReserveNow).toFixed(2));
        const shortage = Math.max(0, Number((totalRequired - totalReserved).toFixed(2)));
        if (shortage > 0) {
          hasShortage = true;
          await createNotification({
            organizationId: orgId,
            targetRoles: ['owner', 'supervisor'],
            type: 'low_inventory',
            title: 'Material Shortage for Order',
            message: `${order.orderNumber} requires ${shortage} more ${mat.unit} of ${mat.name}.`,
            link: '/inventory/procurement',
            session,
          });
        }

        updatedRequirements.push({
          rawMaterialId: mat._id,
          materialName: mat.name,
          unit: mat.unit,
          requiredQuantity: totalRequired,
          reservedQuantity: totalReserved,
          shortageQuantity: shortage,
        });
      }

      order.materialRequirements = updatedRequirements;
      order.materialReservationStatus = hasShortage ? 'shortage' : 'reserved';
      order.status = hasShortage ? 'awaiting_materials' : 'confirmed';
      await order.save(session ? { session } : undefined);

      await createNotification({
        organizationId: orgId,
        targetRoles: ['owner', 'supervisor'],
        type: 'order_confirmed',
        title: hasShortage ? 'Order Awaiting Materials' : 'Order Confirmed & Materials Reserved',
        message: hasShortage
          ? `${order.orderNumber} confirmed with material shortages. Restock or approve shortage resolution.`
          : `${order.orderNumber} confirmed and all raw materials reserved.`,
        link: `/orders/${order._id}`,
        session,
      });

      await recordAuditLog({
        organizationId: orgId,
        actorId: req.user!.id,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        action: 'ORDER_CONFIRMED',
        entityType: 'Order',
        entityId: String(order._id),
        summary: `Confirmed ${order.orderNumber} (${order.materialReservationStatus})`,
        newState: {
          status: order.status,
          materialReservationStatus: order.materialReservationStatus,
        },
        session,
      });

      return order;
    });

    res.json({ order: result });
  } catch (err) {
    next(err);
  }
});

// Owner can explicitly approve a material shortage resolution so order can enter production
router.post('/:id/approve-shortage', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({ note: z.string().min(3) });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const order = await Order.findOne({ _id: req.params.id, organizationId: orgId });
    if (!order) throw new AppError('Order not found', 404);
    if (order.materialReservationStatus !== 'shortage') {
      throw new AppError('Order does not have an unresolved material shortage', 400);
    }

    order.materialReservationStatus = 'shortage_approved';
    order.shortageApprovalNote = body.note;
    order.status = 'confirmed';
    await order.save();

    await recordAuditLog({
      organizationId: orgId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'ORDER_SHORTAGE_APPROVED',
      entityType: 'Order',
      entityId: String(order._id),
      summary: `Approved material shortage override for ${order.orderNumber}: ${body.note}`,
    });

    res.json({ order });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      status: z.enum([
        'draft',
        'confirmed',
        'awaiting_materials',
        'in_production',
        'quality_check',
        'ready_for_dispatch',
        'partially_delivered',
        'completed',
        'cancelled',
      ]),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const order = await runInTransaction(async (session) => {
      const q = Order.findOne({ _id: req.params.id, organizationId: orgId });
      if (session) q.session(session);
      const doc = await q;
      if (!doc) throw new AppError('Order not found', 404);

      if (
        body.status === 'in_production' &&
        doc.materialReservationStatus !== 'reserved' &&
        doc.materialReservationStatus !== 'shortage_approved' &&
        doc.materialRequirements.length > 0
      ) {
        throw new AppError(
          'Orders cannot enter production without material availability or an approved shortage resolution',
          400
        );
      }

      // Release reserved materials if cancelling
      if (body.status === 'cancelled' && doc.status !== 'cancelled') {
        for (const reqItem of doc.materialRequirements) {
          if (reqItem.reservedQuantity > 0) {
            const matQ = RawMaterial.findOne({ _id: reqItem.rawMaterialId, organizationId: orgId });
            if (session) matQ.session(session);
            const mat = await matQ;
            if (mat) {
              const releaseQty = Math.min(mat.reservedQuantity, reqItem.reservedQuantity);
              const prevAvail = mat.availableQuantity;
              const prevRes = mat.reservedQuantity;
              mat.reservedQuantity -= releaseQty;
              mat.availableQuantity += releaseQty;
              await mat.save(session ? { session } : undefined);

              const txDoc = {
                organizationId: orgId,
                rawMaterialId: mat._id,
                type: 'release' as const,
                quantity: releaseQty,
                previousAvailable: prevAvail,
                newAvailable: mat.availableQuantity,
                previousReserved: prevRes,
                newReserved: mat.reservedQuantity,
                referenceType: 'order' as const,
                referenceId: doc.orderNumber,
                notes: `Released on cancellation of ${doc.orderNumber}`,
                performedBy: req.user!.id,
              };
              if (session) await InventoryTransaction.create([txDoc], { session });
              else await InventoryTransaction.create(txDoc);
            }
            reqItem.reservedQuantity = 0;
          }
        }
      }

      const prevStatus = doc.status;
      doc.status = body.status;
      await doc.save(session ? { session } : undefined);

      await recordAuditLog({
        organizationId: orgId,
        actorId: req.user!.id,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        action: 'ORDER_STATUS_UPDATED',
        entityType: 'Order',
        entityId: String(doc._id),
        summary: `Order ${doc.orderNumber} changed from ${prevStatus} to ${body.status}`,
        previousState: { status: prevStatus },
        newState: { status: body.status },
        session,
      });

      return doc;
    });

    res.json({ order });
  } catch (err) {
    next(err);
  }
});

export default router;
