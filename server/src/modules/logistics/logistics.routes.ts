import { Router } from 'express';
import { z } from 'zod';
import { Shipment } from '../../models/Shipment';
import { Order } from '../../models/Order';
import { authenticate, requireRole, requireTenant } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';
import { generateSequenceCode } from '../../utils/counters';
import { recordAuditLog } from '../../utils/audit';
import { createNotification } from '../../utils/notify';
import { runInTransaction } from '../../utils/transaction';

const router = Router();

const shipmentSchema = z.object({
  orderId: z.string(),
  batchIds: z.array(z.string()).default([]),
  quantity: z.coerce.number().int().min(1),
  deliveryLocation: z.string().min(2),
  transporterName: z.string().min(2),
  trackingNumber: z.string().optional(),
  vehicleNumber: z.string().optional().default(''),
  dispatchDate: z.string(),
  expectedDeliveryDate: z.string(),
  deliveryNotes: z.string().optional().default(''),
});

router.get('/shipments', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const shipments = await Shipment.find({ organizationId: req.user!.organizationId })
      .populate({
        path: 'orderId',
        select: 'orderNumber orderType quantity approvedQuantity dispatchedQuantity status customerId',
        populate: { path: 'customerId', select: 'name phone' },
      })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ shipments });
  } catch (err) {
    next(err);
  }
});

router.post('/shipments', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const body = shipmentSchema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const result = await runInTransaction(async (session) => {
      const oQ = Order.findOne({ _id: body.orderId, organizationId: orgId });
      if (session) oQ.session(session);
      const order = await oQ;
      if (!order) throw new AppError('Order not found', 404);

      const existingShipmentsQ = Shipment.find({ orderId: order._id, organizationId: orgId });
      if (session) existingShipmentsQ.session(session);
      const existingShipments = await existingShipmentsQ.lean();
      const alreadyDispatched = existingShipments.reduce((s, sh) => s + sh.quantity, 0);

      // Business Rule 13: Total dispatched quantity must NEVER exceed approved production quantity
      if (alreadyDispatched + body.quantity > order.approvedQuantity) {
        throw new AppError(
          `Dispatch quantity (${alreadyDispatched + body.quantity}) cannot exceed approved production quantity (${order.approvedQuantity})`,
          400
        );
      }

      const shipmentNumber = await generateSequenceCode(Shipment, orgId, 'SHP', 'shipmentNumber');
      const trackingNumber = body.trackingNumber || `TRK-${shipmentNumber}`;

      const shipDoc = {
        organizationId: orgId,
        shipmentNumber,
        orderId: order._id,
        batchIds: body.batchIds,
        quantity: body.quantity,
        deliveryLocation: body.deliveryLocation,
        transporterName: body.transporterName,
        trackingNumber,
        vehicleNumber: body.vehicleNumber,
        dispatchDate: new Date(body.dispatchDate),
        expectedDeliveryDate: new Date(body.expectedDeliveryDate),
        status: 'dispatched' as const,
        deliveryNotes: body.deliveryNotes,
        createdBy: req.user!.id,
      };

      const shipment = session
        ? (await Shipment.create([shipDoc], { session }))[0]
        : await Shipment.create(shipDoc);

      order.dispatchedQuantity = alreadyDispatched + body.quantity;
      if (order.dispatchedQuantity < order.quantity) {
        order.status = 'partially_delivered';
      } else {
        order.status = 'partially_delivered'; // transitions to completed when delivered
      }
      await order.save(session ? { session } : undefined);

      await createNotification({
        organizationId: orgId,
        targetRoles: ['owner', 'supervisor'],
        type: 'shipment',
        title: 'Shipment Dispatched',
        message: `${shipmentNumber} (${body.quantity} units) dispatched for ${order.orderNumber} via ${body.transporterName}.`,
        link: '/logistics/shipments',
        session,
      });

      await recordAuditLog({
        organizationId: orgId,
        actorId: req.user!.id,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        action: 'SHIPMENT_CREATED',
        entityType: 'Shipment',
        entityId: String(shipment._id),
        summary: `Dispatched ${body.quantity} units (${shipmentNumber}) for ${order.orderNumber}`,
        session,
      });

      return { shipment, order };
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.patch('/shipments/:id/status', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      status: z.enum(['scheduled', 'dispatched', 'in_transit', 'delivered']),
      proofOfDelivery: z.string().optional(),
      deliveryNotes: z.string().optional(),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const shipment = await Shipment.findOne({ _id: req.params.id, organizationId: orgId });
    if (!shipment) throw new AppError('Shipment not found', 404);

    shipment.status = body.status;
    if (body.proofOfDelivery) shipment.proofOfDelivery = body.proofOfDelivery;
    if (body.deliveryNotes) shipment.deliveryNotes = body.deliveryNotes;
    if (body.status === 'delivered') {
      shipment.deliveredAt = new Date();
    }
    await shipment.save();

    if (body.status === 'delivered') {
      const allShipments = await Shipment.find({
        orderId: shipment.orderId,
        organizationId: orgId,
      }).lean();
      const deliveredQty = allShipments
        .filter((s) => s.status === 'delivered')
        .reduce((sum, s) => sum + s.quantity, 0);

      const order = await Order.findById(shipment.orderId);
      if (order && deliveredQty >= order.quantity) {
        order.status = 'completed';
        await order.save();
      }
    }

    res.json({ shipment });
  } catch (err) {
    next(err);
  }
});

export default router;
