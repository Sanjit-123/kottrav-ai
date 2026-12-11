import { Router } from 'express';
import { z } from 'zod';
import { Supplier } from '../../models/Supplier';
import { PurchaseOrder } from '../../models/PurchaseOrder';
import { RawMaterial } from '../../models/RawMaterial';
import { InventoryTransaction } from '../../models/InventoryTransaction';
import { Payment } from '../../models/Payment';
import { authenticate, requireRole, requireTenant } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';
import { generateSequenceCode } from '../../utils/counters';
import { recordAuditLog } from '../../utils/audit';
import { createNotification } from '../../utils/notify';
import { runInTransaction } from '../../utils/transaction';

const router = Router();

const supplierSchema = z.object({
  name: z.string().min(2),
  contactPerson: z.string().min(2),
  phone: z.string().min(6),
  email: z.string().optional().default(''),
  address: z.string().min(2),
  categories: z.array(z.string()).default([]),
  leadTimeDays: z.coerce.number().int().min(1).default(5),
  rating: z.coerce.number().min(0).max(5).default(4.5),
});

const poSchema = z.object({
  supplierId: z.string().optional().nullable(),
  items: z
    .array(
      z.object({
        rawMaterialId: z.string(),
        quantity: z.coerce.number().positive(),
        unitPrice: z.coerce.number().min(0),
      })
    )
    .min(1),
  expectedDeliveryDate: z.string().optional(),
  supplierQuotationRef: z.string().optional().default(''),
  notes: z.string().optional().default(''),
});

// Suppliers
router.get('/suppliers', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const suppliers = await Supplier.find({ organizationId: req.user!.organizationId })
      .sort({ name: 1 })
      .lean();
    res.json({ suppliers });
  } catch (err) {
    next(err);
  }
});

router.post('/suppliers', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const body = supplierSchema.parse(req.body);
    const supplier = await Supplier.create({
      ...body,
      organizationId: req.user!.organizationId,
    });
    res.status(201).json({ supplier });
  } catch (err) {
    next(err);
  }
});

// Purchase Orders / Requests
router.get('/purchase-orders', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const purchaseOrders = await PurchaseOrder.find({
      organizationId: req.user!.organizationId,
    })
      .populate('supplierId', 'name phone leadTimeDays')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ purchaseOrders });
  } catch (err) {
    next(err);
  }
});

router.post('/purchase-orders', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const body = poSchema.parse(req.body);
    const orgId = req.user!.organizationId!;
    const poNumber = await generateSequenceCode(PurchaseOrder, orgId, 'PO', 'poNumber');

    const enrichedItems = [];
    let totalAmount = 0;
    for (const item of body.items) {
      const mat = await RawMaterial.findOne({ _id: item.rawMaterialId, organizationId: orgId }).lean();
      if (!mat) throw new AppError('Raw material not found in organization', 404);
      const totalPrice = item.quantity * item.unitPrice;
      totalAmount += totalPrice;
      enrichedItems.push({
        rawMaterialId: mat._id,
        materialName: mat.name,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        totalPrice,
      });
    }

    const po = await PurchaseOrder.create({
      organizationId: orgId,
      poNumber,
      supplierId: body.supplierId || null,
      status: 'requested',
      items: enrichedItems,
      totalAmount,
      supplierQuotationRef: body.supplierQuotationRef,
      expectedDeliveryDate: body.expectedDeliveryDate ? new Date(body.expectedDeliveryDate) : undefined,
      notes: body.notes,
      createdBy: req.user!.id,
    });

    await createNotification({
      organizationId: orgId,
      targetRoles: ['owner', 'supervisor'],
      type: 'procurement',
      title: 'Purchase Request Created',
      message: `${poNumber} created for ₹${totalAmount.toLocaleString('en-IN')}.`,
      link: '/inventory/procurement',
    });

    res.status(201).json({ purchaseOrder: po });
  } catch (err) {
    next(err);
  }
});

router.patch('/purchase-orders/:id/status', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      status: z.enum([
        'requested',
        'quotation_received',
        'approved',
        'ordered',
        'in_transit',
        'delivered',
        'cancelled',
      ]),
      supplierQuotationRef: z.string().optional(),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const po = await runInTransaction(async (session) => {
      const query = PurchaseOrder.findOne({ _id: req.params.id, organizationId: orgId });
      if (session) query.session(session);
      const doc = await query;
      if (!doc) throw new AppError('Purchase order not found', 404);

      const prevStatus = doc.status;
      if (prevStatus === 'delivered' && body.status === 'delivered') {
        throw new AppError('Purchase order is already delivered', 400);
      }

      doc.status = body.status;
      if (body.supplierQuotationRef) doc.supplierQuotationRef = body.supplierQuotationRef;

      if (body.status === 'delivered') {
        doc.deliveredAt = new Date();
        // Automatically restock raw materials and log procurement expense
        for (const item of doc.items) {
          const matQuery = RawMaterial.findOne({ _id: item.rawMaterialId, organizationId: orgId });
          if (session) matQuery.session(session);
          const mat = await matQuery;
          if (mat) {
            const prevAvail = mat.availableQuantity;
            mat.availableQuantity += item.quantity;
            mat.lastRestockedAt = new Date();
            await mat.save(session ? { session } : undefined);

            const txDoc = {
              organizationId: orgId,
              rawMaterialId: mat._id,
              type: 'add' as const,
              quantity: item.quantity,
              previousAvailable: prevAvail,
              newAvailable: mat.availableQuantity,
              previousReserved: mat.reservedQuantity,
              newReserved: mat.reservedQuantity,
              referenceType: 'purchase_order' as const,
              referenceId: doc.poNumber,
              notes: `Received via ${doc.poNumber}`,
              performedBy: req.user!.id,
            };
            if (session) await InventoryTransaction.create([txDoc], { session });
            else await InventoryTransaction.create(txDoc);
          }
        }

        const payNum = await generateSequenceCode(Payment, orgId, 'EXP', 'paymentNumber');
        const payDoc = {
          organizationId: orgId,
          paymentNumber: payNum,
          direction: 'expense' as const,
          paymentType: 'procurement' as const,
          supplierId: doc.supplierId || null,
          amount: doc.totalAmount,
          status: 'paid' as const,
          paymentMethod: 'bank_transfer' as const,
          paidAt: new Date(),
          approvedBy: req.user!.id,
          notes: `Procurement settlement for ${doc.poNumber}`,
          createdBy: req.user!.id,
        };
        if (session) await Payment.create([payDoc], { session });
        else await Payment.create(payDoc);
      }

      await doc.save(session ? { session } : undefined);

      await recordAuditLog({
        organizationId: orgId,
        actorId: req.user!.id,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        action: 'PURCHASE_ORDER_STATUS_UPDATED',
        entityType: 'PurchaseOrder',
        entityId: String(doc._id),
        summary: `${doc.poNumber} status changed from ${prevStatus} to ${body.status}`,
        previousState: { status: prevStatus },
        newState: { status: body.status },
        session,
      });

      return doc;
    });

    res.json({ purchaseOrder: po });
  } catch (err) {
    next(err);
  }
});

export default router;
