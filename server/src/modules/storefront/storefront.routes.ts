import { Request, Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env';
import { Organization } from '../../models/Organization';
import { User } from '../../models/User';
import { Customer, CustomerType } from '../../models/Customer';
import { Product } from '../../models/Product';
import { RawMaterial } from '../../models/RawMaterial';
import { InventoryTransaction } from '../../models/InventoryTransaction';
import { Order, OrderStatus } from '../../models/Order';
import { Quotation } from '../../models/Quotation';
import { Payment } from '../../models/Payment';
import { AppError } from '../../middleware/errorHandler';
import { generateSequenceCode } from '../../utils/counters';
import { recordAuditLog } from '../../utils/audit';
import { createNotification } from '../../utils/notify';
import { runInTransaction } from '../../utils/transaction';

const router = Router();

const optStr = (fallback = '') =>
  z
    .string()
    .trim()
    .nullish()
    .transform((v) => (v && v.length > 0 ? v : fallback));

const storefrontOrderSchema = z.object({
  organizationId: z.string().nullish().transform((v) => v || undefined),
  externalOrderRef: z.string().trim().max(80).nullish().transform((v) => v || undefined),
  orderType: z.enum(['individual', 'bulk']),
  confirmImmediately: z.boolean().optional(),
  createQuotation: z.boolean().optional(),
  paidAmount: z.coerce.number().min(0).optional().default(0),
  paymentMethod: z.enum(['upi', 'bank_transfer', 'cash', 'cheque']).optional().default('upi'),
  customer: z.object({
    name: z.string().trim().min(2),
    type: z
      .enum(['individual', 'retail', 'wholesaler', 'corporate', 'ecommerce', 'government', 'exporter'])
      .optional(),
    contactPerson: optStr(''),
    email: optStr(''),
    phone: z.string().trim().min(5),
    address: z.string().trim().min(3),
    city: optStr(''),
    state: optStr('Tamil Nadu'),
    gstNumber: optStr(''),
  }),
  product: z.object({
    sku: z.string().trim().min(1),
    name: z.string().trim().min(2),
    category: optStr('Handicrafts'),
    subcategory: optStr(''),
    unitPrice: z.coerce.number().min(0),
    imageUrl: optStr(''),
    description: optStr(''),
  }),
  quantity: z.coerce.number().int().min(1),
  unitPrice: z.coerce.number().min(0).optional(),
  deliveryDeadline: z.string().nullish().transform((v) => v || undefined),
  deliveryLocation: z.string().trim().min(2),
  specifications: optStr(''),
  qualityRequirements: optStr(''),
  packagingRequirements: optStr(''),
  paymentTerms: z.string().nullish().transform((v) => v || undefined),
  advancePaymentRequired: z.coerce.number().min(0).optional().default(0),
  specialInstructions: optStr(''),
});

function verifyStorefrontKey(req: Request) {
  const key = req.header('x-storefront-key');
  if (!key || key !== env.storefrontWebhookKey) {
    throw new AppError('Invalid or missing x-storefront-key header', 401);
  }
}

async function resolveTargetOrgAndOwner(requestedOrgId?: string) {
  const org = requestedOrgId
    ? await Organization.findOne({ _id: requestedOrgId, status: 'approved' }).lean()
    : (await Organization.findOne({ contactEmail: 'owner@kavericrafts.in', status: 'approved' }).lean()) ||
      (await Organization.findOne({ status: 'approved' }).sort({ createdAt: 1 }).lean());

  if (!org) {
    throw new AppError('No active approved ERP organization found to receive storefront order', 404);
  }

  const owner =
    (await User.findOne({ organizationId: org._id, role: 'owner', status: 'active' }).lean()) ||
    (await User.findOne({ organizationId: org._id, status: 'active' }).lean());

  if (!owner) {
    throw new AppError('No active owner user found for target organization', 404);
  }

  return { org, owner };
}

function inferSkillsForCategory(category: string, subcategory = ''): string[] {
  const text = `${category} ${subcategory}`.toLowerCase();
  if (text.includes('coconut')) return ['Wood Carving', 'Finishing', 'Packaging'];
  if (text.includes('jewel') || text.includes('bridal') || text.includes('festival')) {
    return ['Painting', 'Finishing', 'Packaging'];
  }
  if (text.includes('banana') || text.includes('hamper') || text.includes('handicraft')) {
    return ['Textile Weaving', 'Finishing', 'Packaging'];
  }
  return ['Finishing', 'Packaging'];
}

router.get('/health', (_req, res) => {
  res.json({ status: 'ok', integration: 'kottravai_storefront' });
});

router.get('/orders/recent', async (req, res, next) => {
  try {
    verifyStorefrontKey(req);
    const { org } = await resolveTargetOrgAndOwner(
      typeof req.query.organizationId === 'string' ? req.query.organizationId : undefined
    );

    const orders = await Order.find({
      organizationId: org._id,
      source: 'kottravai_storefront',
    })
      .populate('customerId', 'name type city email phone')
      .populate('productId', 'name sku category unitPrice imageUrl')
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    res.json({
      organizationName: org.name,
      orders,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/orders', async (req, res, next) => {
  try {
    verifyStorefrontKey(req);
    const body = storefrontOrderSchema.parse(req.body);
    const { org, owner } = await resolveTargetOrgAndOwner(body.organizationId);
    const orgId = String(org._id);
    const actorId = String(owner._id);

    const externalRef =
      body.externalOrderRef && body.externalOrderRef.trim()
        ? body.externalOrderRef.trim()
        : `${body.orderType === 'bulk' ? 'B2B' : 'WEB'}-${Date.now().toString().slice(-6)}`;

    // Idempotency check if caller retried the same external order reference
    const existing = await Order.findOne({ organizationId: org._id, externalOrderRef: externalRef })
      .populate('customerId', 'name type phone city')
      .populate('productId', 'name sku unitPrice')
      .lean();
    if (existing) {
      res.status(200).json({
        deduplicated: true,
        order: existing,
        erpUrl: `/orders/${existing._id}`,
      });
      return;
    }

    const result = await runInTransaction(async (session) => {
      // 1. Upsert Customer within target org
      const customerType: CustomerType =
        body.customer.type || (body.orderType === 'bulk' ? 'corporate' : 'individual');
      const emailLower = body.customer.email.toLowerCase();

      const customerFilter: Record<string, unknown> = { organizationId: org._id };
      if (emailLower) {
        customerFilter.email = emailLower;
      } else {
        customerFilter.phone = body.customer.phone;
        customerFilter.name = body.customer.name;
      }

      const custQ = Customer.findOne(customerFilter);
      if (session) custQ.session(session);
      let customer = await custQ;

      if (!customer) {
        const custDoc = {
          organizationId: org._id,
          name: body.customer.name,
          type: customerType,
          contactPerson: body.customer.contactPerson || body.customer.name,
          email: emailLower,
          phone: body.customer.phone,
          address: body.customer.address,
          city: body.customer.city,
          state: body.customer.state || 'Tamil Nadu',
          gstNumber: body.customer.gstNumber,
          notes: 'Created automatically via Kottravai Storefront checkout',
        };
        if (session) {
          const [created] = await Customer.create([custDoc], { session });
          customer = created;
        } else {
          customer = await Customer.create(custDoc);
        }
      }

      // 2. Upsert Product by SKU within target org
      const prodQ = Product.findOne({ organizationId: org._id, sku: body.product.sku });
      if (session) prodQ.session(session);
      let product = await prodQ;

      if (!product) {
        // Link a lightweight BOM to org's existing RawMaterials if present so material check works seamlessly
        const matQ = RawMaterial.find({ organizationId: org._id }).limit(2);
        if (session) matQ.session(session);
        const orgMaterials = await matQ;

        const billOfMaterials = orgMaterials.slice(0, 1).map((m) => ({
          rawMaterialId: m._id,
          materialName: m.name,
          quantityPerUnit: body.product.category.toLowerCase().includes('jewel') ? 0.05 : 0.15,
          unit: m.unit,
        }));

        const unitPrice = body.unitPrice ?? body.product.unitPrice;
        const prodDoc = {
          organizationId: org._id,
          sku: body.product.sku,
          name: body.product.name,
          category: body.product.category || 'Handicrafts',
          description: body.product.description || `${body.product.name} (${body.product.subcategory || body.product.category})`,
          unitPrice,
          requiredSkills: inferSkillsForCategory(body.product.category, body.product.subcategory),
          estimatedHoursPerUnit: body.product.category.toLowerCase().includes('hamper') ? 0.6 : 0.35,
          packagingCostPerUnit: Math.max(10, Math.round(unitPrice * 0.05)),
          laborCostPerUnit: Math.max(25, Math.round(unitPrice * 0.25)),
          imageUrl: body.product.imageUrl || '',
          billOfMaterials,
          isActive: true,
        };
        if (session) {
          const [createdProd] = await Product.create([prodDoc], { session });
          product = createdProd;
        } else {
          product = await Product.create(prodDoc);
        }
      }

      // 3. Create Order
      const prefix = body.orderType === 'bulk' ? 'BO' : 'ORD';
      const orderNumber = await generateSequenceCode(Order, orgId, prefix, 'orderNumber', session);
      const unitPrice = body.unitPrice ?? body.product.unitPrice ?? product.unitPrice;
      const totalAmount = Number((unitPrice * body.quantity).toFixed(2));
      const paidAmount = Math.min(totalAmount, Math.max(0, Number((body.paidAmount || 0).toFixed(2))));

      const paymentStatus =
        paidAmount <= 0
          ? 'unpaid'
          : paidAmount >= totalAmount
            ? 'paid'
            : body.orderType === 'bulk'
              ? 'advance_paid'
              : 'partially_paid';

      const defaultLeadDays = body.orderType === 'bulk' ? 21 : 7;
      const deliveryDeadline = body.deliveryDeadline
        ? new Date(body.deliveryDeadline)
        : new Date(Date.now() + defaultLeadDays * 24 * 60 * 60 * 1000);

      if (Number.isNaN(deliveryDeadline.getTime())) {
        throw new AppError('Invalid deliveryDeadline date format', 400);
      }

      const confirmImmediately =
        body.confirmImmediately !== undefined ? body.confirmImmediately : body.orderType === 'individual';

      let hasShortage = false;
      const materialRequirements = [];

      for (const bom of product.billOfMaterials || []) {
        const requiredQty = Number((bom.quantityPerUnit * body.quantity).toFixed(2));
        let reservedQty = 0;
        let shortageQty = 0;

        if (confirmImmediately) {
          const matQ = RawMaterial.findOne({ _id: bom.rawMaterialId, organizationId: org._id });
          if (session) matQ.session(session);
          const mat = await matQ;

          if (!mat) {
            hasShortage = true;
            shortageQty = requiredQty;
          } else {
            const canReserve = Math.min(mat.availableQuantity, requiredQty);
            if (canReserve > 0) {
              const prevAvail = mat.availableQuantity;
              const prevRes = mat.reservedQuantity;
              mat.availableQuantity = Number((mat.availableQuantity - canReserve).toFixed(2));
              mat.reservedQuantity = Number((mat.reservedQuantity + canReserve).toFixed(2));
              await mat.save(session ? { session } : undefined);

              const txDoc = {
                organizationId: org._id,
                rawMaterialId: mat._id,
                type: 'reserve' as const,
                quantity: canReserve,
                previousAvailable: prevAvail,
                newAvailable: mat.availableQuantity,
                previousReserved: prevRes,
                newReserved: mat.reservedQuantity,
                referenceType: 'order' as const,
                referenceId: orderNumber,
                notes: `Reserved for storefront order ${orderNumber} (${externalRef})`,
                performedBy: owner._id,
              };
              if (session) await InventoryTransaction.create([txDoc], { session });
              else await InventoryTransaction.create(txDoc);
            }
            reservedQty = canReserve;
            shortageQty = Math.max(0, Number((requiredQty - reservedQty).toFixed(2)));
            if (shortageQty > 0) {
              hasShortage = true;
            }
          }
        }

        materialRequirements.push({
          rawMaterialId: bom.rawMaterialId,
          materialName: bom.materialName,
          unit: bom.unit,
          requiredQuantity: requiredQty,
          reservedQuantity: reservedQty,
          shortageQuantity: shortageQty,
        });
      }

      const status: OrderStatus = confirmImmediately
        ? hasShortage
          ? 'awaiting_materials'
          : 'confirmed'
        : 'draft';

      const materialReservationStatus = confirmImmediately
        ? hasShortage
          ? 'shortage'
          : 'reserved'
        : 'pending';

      const orderDoc = {
        organizationId: org._id,
        orderNumber,
        orderType: body.orderType,
        customerId: customer._id,
        customerCategory: customer.type,
        productId: product._id,
        quantity: body.quantity,
        unitPrice,
        totalAmount,
        specifications: body.specifications || `Storefront SKU ${product.sku} (${externalRef})`,
        deliveryDeadline,
        deliveryLocation: body.deliveryLocation,
        qualityRequirements:
          body.qualityRequirements ||
          (body.orderType === 'bulk' ? 'Batch QC inspection >= 96% pass rate' : 'Standard retail QC'),
        packagingRequirements:
          body.packagingRequirements ||
          (body.orderType === 'bulk' ? 'Export-grade corrugated master cartons' : 'Eco kraft gift box'),
        paymentTerms:
          body.paymentTerms || (body.orderType === 'bulk' ? '30% Advance, 70% on Dispatch' : 'Prepaid / Storefront Checkout'),
        advancePaymentRequired: body.advancePaymentRequired,
        specialInstructions: body.specialInstructions,
        contractAttachments: [],
        status,
        materialReservationStatus,
        materialRequirements,
        paidAmount,
        paymentStatus,
        source: 'kottravai_storefront' as const,
        externalOrderRef: externalRef,
        createdBy: owner._id,
      };

      const createdOrder = session
        ? (await Order.create([orderDoc], { session }))[0]
        : await Order.create(orderDoc);

      // 4. Optional Quotation for B2B Bulk Inquiries
      let quotation = null;
      if (body.orderType === 'bulk' && body.createQuotation) {
        const quotationNumber = await generateSequenceCode(Quotation, orgId, 'QT', 'quotationNumber', session);
        const totalSellingPrice = totalAmount;
        const materialCost = Math.round(totalSellingPrice * 0.28);
        const artisanWages = Math.round(totalSellingPrice * 0.3);
        const packagingCost = Math.round(totalSellingPrice * 0.05);
        const transportationCost = Math.round(totalSellingPrice * 0.04);
        const operationalExpenses = Math.round(totalSellingPrice * 0.05);
        const totalManufacturingCost =
          materialCost + artisanWages + packagingCost + transportationCost + operationalExpenses;
        const grossContribution = totalSellingPrice - totalManufacturingCost;
        const marginPercent =
          totalSellingPrice > 0 ? Number(((grossContribution / totalSellingPrice) * 100).toFixed(1)) : 0;

        const qtDoc = {
          organizationId: org._id,
          quotationNumber,
          customerId: customer._id,
          orderId: createdOrder._id,
          productId: product._id,
          quantity: body.quantity,
          unitSellingPrice: unitPrice,
          totalSellingPrice,
          costs: {
            materialCost,
            artisanWages,
            packagingCost,
            transportationCost,
            operationalExpenses,
            otherCosts: 0,
          },
          totalManufacturingCost,
          grossContribution,
          marginPercent,
          status: confirmImmediately ? ('converted' as const) : ('sent' as const),
          validUntil: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
          notes: `Auto-generated from Kottravai Storefront B2B Request (${externalRef})`,
        };

        quotation = session
          ? (await Quotation.create([qtDoc], { session }))[0]
          : await Quotation.create(qtDoc);

        createdOrder.quotationId = quotation._id;
        await createdOrder.save(session ? { session } : undefined);
      }

      // 5. Optional inbound Customer Payment record
      if (paidAmount > 0) {
        const paymentNumber = await generateSequenceCode(Payment, orgId, 'PAY', 'paymentNumber', session);
        const payDoc = {
          organizationId: org._id,
          paymentNumber,
          direction: 'customer_inbound' as const,
          paymentType:
            body.orderType === 'bulk' || paidAmount < totalAmount
              ? ('advance' as const)
              : ('final' as const),
          orderId: createdOrder._id,
          customerId: customer._id,
          amount: paidAmount,
          status: 'paid' as const,
          paymentMethod: body.paymentMethod,
          referenceNumber: externalRef,
          paidAt: new Date(),
          notes: `Received via Kottravai Storefront (${externalRef})`,
          createdBy: owner._id,
        };
        if (session) await Payment.create([payDoc], { session });
        else await Payment.create(payDoc);
      }

      // 6. Real-time ERP Notification & Audit Log
      await createNotification({
        organizationId: orgId,
        targetRoles: ['owner', 'supervisor'],
        type: body.orderType === 'bulk' ? 'bulk_order' : 'order_confirmed',
        title:
          body.orderType === 'bulk'
            ? 'New B2B Order from Kottravai Website'
            : 'New Customer Order from Kottravai Website',
        message: `${orderNumber} (${externalRef}) from ${customer.name} — ${body.quantity} × ${product.name} (₹${totalAmount.toLocaleString('en-IN')}).`,
        link: `/orders/${createdOrder._id}`,
        session,
      });

      await recordAuditLog({
        organizationId: orgId,
        actorId,
        actorName: 'Kottravai Website Storefront',
        actorRole: 'integration',
        action: 'STOREFRONT_ORDER_RECEIVED',
        entityType: 'Order',
        entityId: String(createdOrder._id),
        summary: `Received ${body.orderType} storefront order ${orderNumber} (${externalRef}) for ${body.quantity} units of ${product.name}`,
        newState: {
          orderNumber,
          externalOrderRef: externalRef,
          status,
          totalAmount,
        },
        session,
      });

      return { order: createdOrder, customer, product, quotation };
    });

    res.status(201).json({
      deduplicated: false,
      order: result.order,
      customer: result.customer,
      product: result.product,
      quotation: result.quotation,
      erpUrl: `/orders/${result.order._id}`,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
