import { Router } from 'express';
import { z } from 'zod';
import { Quotation } from '../../models/Quotation';
import { Order } from '../../models/Order';
import { Product } from '../../models/Product';
import { Customer } from '../../models/Customer';
import { RawMaterial } from '../../models/RawMaterial';
import { authenticate, requireRole, requireTenant } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';
import { generateSequenceCode } from '../../utils/counters';
import { recordAuditLog } from '../../utils/audit';

const router = Router();

const quotationSchema = z.object({
  customerId: z.string(),
  orderId: z.string().nullable().optional(),
  productId: z.string(),
  quantity: z.coerce.number().int().min(1),
  unitSellingPrice: z.coerce.number().min(0),
  costs: z.object({
    materialCost: z.coerce.number().min(0),
    artisanWages: z.coerce.number().min(0),
    packagingCost: z.coerce.number().min(0),
    transportationCost: z.coerce.number().min(0),
    operationalExpenses: z.coerce.number().min(0),
    otherCosts: z.coerce.number().min(0).default(0),
  }),
  validUntil: z.string().optional(),
  notes: z.string().optional().default(''),
});

function computeQuotationTotals(unitSellingPrice: number, quantity: number, costs: z.infer<typeof quotationSchema>['costs']) {
  const totalSellingPrice = unitSellingPrice * quantity;
  const totalManufacturingCost =
    costs.materialCost +
    costs.artisanWages +
    costs.packagingCost +
    costs.transportationCost +
    costs.operationalExpenses +
    (costs.otherCosts || 0);
  const grossContribution = totalSellingPrice - totalManufacturingCost;
  const marginPercent =
    totalSellingPrice > 0 ? Number(((grossContribution / totalSellingPrice) * 100).toFixed(2)) : 0;

  return { totalSellingPrice, totalManufacturingCost, grossContribution, marginPercent };
}

router.get('/', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const quotations = await Quotation.find({ organizationId: req.user!.organizationId })
      .populate('customerId', 'name type contactPerson phone')
      .populate('productId', 'name sku unitPrice')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ quotations });
  } catch (err) {
    next(err);
  }
});

// Helper endpoint: estimate BOM material cost & default wages for a product + quantity
router.get('/estimate', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const productId = String(req.query.productId || '');
    const quantity = Math.max(1, Number(req.query.quantity || 1));
    const product = await Product.findOne({
      _id: productId,
      organizationId: req.user!.organizationId,
    }).lean();
    if (!product) throw new AppError('Product not found', 404);

    let materialCost = 0;
    for (const item of product.billOfMaterials || []) {
      const mat = await RawMaterial.findById(item.rawMaterialId).lean();
      if (mat) {
        materialCost += item.quantityPerUnit * quantity * mat.unitPurchasePrice;
      }
    }

    const artisanWages = (product.laborCostPerUnit || 40) * quantity;
    const packagingCost = (product.packagingCostPerUnit || 15) * quantity;
    const transportationCost = Math.round(quantity * 4.5);
    const operationalExpenses = Math.round((materialCost + artisanWages) * 0.08);

    res.json({
      unitSellingPrice: product.unitPrice,
      costs: {
        materialCost: Math.round(materialCost),
        artisanWages: Math.round(artisanWages),
        packagingCost: Math.round(packagingCost),
        transportationCost,
        operationalExpenses,
        otherCosts: 0,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const body = quotationSchema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const [customer, product] = await Promise.all([
      Customer.findOne({ _id: body.customerId, organizationId: orgId }),
      Product.findOne({ _id: body.productId, organizationId: orgId }),
    ]);
    if (!customer) throw new AppError('Customer not found', 404);
    if (!product) throw new AppError('Product not found', 404);

    const quotationNumber = await generateSequenceCode(Quotation, orgId, 'QT', 'quotationNumber');
    const totals = computeQuotationTotals(body.unitSellingPrice, body.quantity, body.costs);

    // Note: Generating a quotation does NOT auto-confirm any order.
    const quotation = await Quotation.create({
      organizationId: orgId,
      quotationNumber,
      customerId: body.customerId,
      orderId: body.orderId || null,
      productId: body.productId,
      quantity: body.quantity,
      unitSellingPrice: body.unitSellingPrice,
      costs: body.costs,
      ...totals,
      status: 'draft',
      validUntil: body.validUntil ? new Date(body.validUntil) : new Date(Date.now() + 14 * 86400000),
      notes: body.notes,
    });

    res.status(201).json({ quotation });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const body = quotationSchema.partial().parse(req.body);
    const q = await Quotation.findOne({ _id: req.params.id, organizationId: req.user!.organizationId });
    if (!q) throw new AppError('Quotation not found', 404);
    if (q.status === 'converted') throw new AppError('Cannot edit a converted quotation', 400);

    if (body.quantity !== undefined) q.quantity = body.quantity;
    if (body.unitSellingPrice !== undefined) q.unitSellingPrice = body.unitSellingPrice;
    if (body.costs) q.costs = { ...q.costs, ...body.costs };
    if (body.notes !== undefined) q.notes = body.notes;
    if (body.validUntil) q.validUntil = new Date(body.validUntil);

    const totals = computeQuotationTotals(q.unitSellingPrice, q.quantity, q.costs);
    q.totalSellingPrice = totals.totalSellingPrice;
    q.totalManufacturingCost = totals.totalManufacturingCost;
    q.grossContribution = totals.grossContribution;
    q.marginPercent = totals.marginPercent;

    await q.save();
    res.json({ quotation: q });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/decision', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({ decision: z.enum(['sent', 'approved', 'rejected']) });
    const body = schema.parse(req.body);
    const q = await Quotation.findOne({ _id: req.params.id, organizationId: req.user!.organizationId });
    if (!q) throw new AppError('Quotation not found', 404);

    q.status = body.decision;
    if (body.decision === 'approved') {
      q.approvedBy = req.user!.id as unknown as typeof q.approvedBy;
      q.approvedAt = new Date();
    }
    await q.save();

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: `QUOTATION_${body.decision.toUpperCase()}`,
      entityType: 'Quotation',
      entityId: String(q._id),
      summary: `Quotation ${q.quotationNumber} marked as ${body.decision}`,
    });

    res.json({ quotation: q });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/convert', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const q = await Quotation.findOne({ _id: req.params.id, organizationId: orgId });
    if (!q) throw new AppError('Quotation not found', 404);
    if (q.status !== 'approved') {
      throw new AppError('Only approved quotations can be converted into orders', 400);
    }

    const customer = await Customer.findById(q.customerId).lean();
    const isBulk = q.quantity >= 100 || (customer && customer.type !== 'individual');
    const orderNumber = await generateSequenceCode(
      Order,
      orgId,
      isBulk ? 'BO' : 'ORD',
      'orderNumber'
    );

    const order = await Order.create({
      organizationId: orgId,
      orderNumber,
      orderType: isBulk ? 'bulk' : 'individual',
      customerId: q.customerId,
      customerCategory: customer?.type || 'corporate',
      productId: q.productId,
      quantity: q.quantity,
      unitPrice: q.unitSellingPrice,
      totalAmount: q.totalSellingPrice,
      deliveryDeadline: new Date(Date.now() + 21 * 86400000),
      deliveryLocation: customer?.address || 'Primary Dispatch Address',
      quotationId: q._id,
      status: 'draft',
      createdBy: req.user!.id,
    });

    q.status = 'converted';
    q.orderId = order._id;
    await q.save();

    await recordAuditLog({
      organizationId: orgId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'QUOTATION_CONVERTED_TO_ORDER',
      entityType: 'Order',
      entityId: String(order._id),
      summary: `Converted approved quotation ${q.quotationNumber} into ${orderNumber}`,
    });

    res.status(201).json({ order, quotation: q });
  } catch (err) {
    next(err);
  }
});

export default router;
