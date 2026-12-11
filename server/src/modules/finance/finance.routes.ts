import { Router } from 'express';
import { z } from 'zod';
import { Payment } from '../../models/Payment';
import { Invoice } from '../../models/Invoice';
import { Order } from '../../models/Order';
import { ProductionBatch } from '../../models/ProductionBatch';
import { Artisan } from '../../models/Artisan';
import { authenticate, requireRole, requireTenant } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';
import { generateSequenceCode } from '../../utils/counters';
import { recordAuditLog } from '../../utils/audit';
import { createNotification } from '../../utils/notify';
import { runInTransaction } from '../../utils/transaction';

const router = Router();

router.get('/summary', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const [payments, invoices, orders] = await Promise.all([
      Payment.find({ organizationId: orgId })
        .populate('customerId', 'name')
        .populate('artisanId', 'name artisanCode')
        .populate('orderId', 'orderNumber')
        .populate('batchId', 'batchNumber')
        .sort({ createdAt: -1 })
        .lean(),
      Invoice.find({ organizationId: orgId })
        .populate('customerId', 'name')
        .populate('orderId', 'orderNumber')
        .sort({ createdAt: -1 })
        .lean(),
      Order.find({ organizationId: orgId, status: { $ne: 'cancelled' } }).lean(),
    ]);

    const totalRevenue = orders.reduce((s, o) => s + o.totalAmount, 0);
    const receivedCustomerPayments = payments
      .filter((p) => p.direction === 'customer_inbound' && p.status === 'paid')
      .reduce((s, p) => s + p.amount, 0);
    const artisanWagesPaid = payments
      .filter((p) => p.direction === 'artisan_outbound' && p.status === 'paid')
      .reduce((s, p) => s + p.amount, 0);
    const artisanWagesPending = payments
      .filter((p) => p.direction === 'artisan_outbound' && ['pending', 'approved'].includes(p.status))
      .reduce((s, p) => s + p.amount, 0);
    const procurementExpenses = payments
      .filter((p) => p.direction === 'expense' && p.paymentType === 'procurement')
      .reduce((s, p) => s + p.amount, 0);
    const operationalExpenses = payments
      .filter((p) => p.direction === 'expense' && p.paymentType === 'operational')
      .reduce((s, p) => s + p.amount, 0);
    const outstandingCustomerInvoices = Math.max(0, totalRevenue - receivedCustomerPayments);

    res.json({
      summary: {
        totalRevenue,
        receivedCustomerPayments,
        outstandingCustomerInvoices,
        artisanWagesPaid,
        artisanWagesPending,
        procurementExpenses,
        operationalExpenses,
        totalExpenses: artisanWagesPaid + procurementExpenses + operationalExpenses,
        netContribution:
          totalRevenue - (artisanWagesPaid + artisanWagesPending + procurementExpenses + operationalExpenses),
      },
      payments,
      invoices,
    });
  } catch (err) {
    next(err);
  }
});

// Create Artisan Payment strictly from supervisor-verified / approved batch quantities
router.post('/artisan-payments', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      batchId: z.string(),
      paymentType: z.enum(['piece_rate', 'daily_wage', 'batch_based']).default('piece_rate'),
      ratePerUnit: z.coerce.number().min(0).optional(),
      paymentMethod: z.enum(['upi', 'bank_transfer', 'cash', 'cheque']).default('upi'),
      notes: z.string().optional().default(''),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const batch = await ProductionBatch.findOne({ _id: body.batchId, organizationId: orgId });
    if (!batch) throw new AppError('Production batch not found', 404);

    // Business Rule 11 & 12: Payments must use verified/approved production quantities, never rejected units
    const eligibleUnits = batch.approvedQuantity > 0 ? batch.approvedQuantity : batch.verifiedQuantity;
    if (eligibleUnits <= 0) {
      throw new AppError(
        'Only supervisor-verified or quality-approved production quantities are eligible for artisan payment',
        400
      );
    }

    const artisan = await Artisan.findById(batch.artisanId);
    if (!artisan) throw new AppError('Artisan not found', 404);

    const rate = body.ratePerUnit ?? artisan.defaultPieceRate;
    const amount = Number((eligibleUnits * rate).toFixed(2));
    const paymentNumber = await generateSequenceCode(Payment, orgId, 'PAY-ART', 'paymentNumber');

    const payment = await Payment.create({
      organizationId: orgId,
      paymentNumber,
      direction: 'artisan_outbound',
      paymentType: body.paymentType,
      orderId: batch.orderId,
      batchId: batch._id,
      artisanId: artisan._id,
      verifiedUnits: eligibleUnits,
      ratePerUnit: rate,
      amount,
      status: 'pending',
      paymentMethod: body.paymentMethod,
      notes: body.notes || `Verified payment for ${eligibleUnits} approved units (${batch.batchNumber})`,
      createdBy: req.user!.id,
    });

    await recordAuditLog({
      organizationId: orgId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'ARTISAN_PAYMENT_CREATED',
      entityType: 'Payment',
      entityId: String(payment._id),
      summary: `Created artisan payment ${paymentNumber} for ${artisan.name}: ${eligibleUnits} units x ₹${rate} = ₹${amount}`,
    });

    res.status(201).json({ payment });
  } catch (err) {
    next(err);
  }
});

// Approve / Mark Paid for Artisan Payment
router.patch('/payments/:id/status', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      status: z.enum(['approved', 'paid', 'cancelled']),
      referenceNumber: z.string().optional(),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const payment = await Payment.findOne({ _id: req.params.id, organizationId: orgId });
    if (!payment) throw new AppError('Payment not found', 404);

    payment.status = body.status;
    if (body.referenceNumber) payment.referenceNumber = body.referenceNumber;
    if (body.status === 'approved' || body.status === 'paid') {
      payment.approvedBy = req.user!.id as unknown as typeof payment.approvedBy;
    }
    if (body.status === 'paid') {
      payment.paidAt = new Date();
    }
    await payment.save();

    if (payment.artisanId && body.status === 'paid') {
      const artisan = await Artisan.findById(payment.artisanId);
      if (artisan) {
        await createNotification({
          organizationId: orgId,
          userId: artisan.userId,
          targetRoles: ['artisan'],
          type: 'payment',
          title: 'Payment Credited',
          message: `₹${payment.amount.toLocaleString('en-IN')} (${payment.paymentNumber}) has been paid.`,
          link: '/artisan/earnings',
        });
      }
    }

    await recordAuditLog({
      organizationId: orgId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'PAYMENT_STATUS_UPDATED',
      entityType: 'Payment',
      entityId: String(payment._id),
      summary: `Payment ${payment.paymentNumber} marked as ${body.status} (₹${payment.amount})`,
    });

    res.json({ payment });
  } catch (err) {
    next(err);
  }
});

// Record Customer Payment (Advance / Partial / Milestone / Final)
router.post('/customer-payments', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      orderId: z.string(),
      paymentType: z.enum(['advance', 'partial', 'milestone', 'final']),
      amount: z.coerce.number().positive(),
      paymentMethod: z.enum(['upi', 'bank_transfer', 'cash', 'cheque']).default('bank_transfer'),
      referenceNumber: z.string().optional().default(''),
      notes: z.string().optional().default(''),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const result = await runInTransaction(async (session) => {
      const oQ = Order.findOne({ _id: body.orderId, organizationId: orgId });
      if (session) oQ.session(session);
      const order = await oQ;
      if (!order) throw new AppError('Order not found', 404);

      const paymentNumber = await generateSequenceCode(Payment, orgId, 'PAY-CUST', 'paymentNumber');
      const payDoc = {
        organizationId: orgId,
        paymentNumber,
        direction: 'customer_inbound' as const,
        paymentType: body.paymentType,
        orderId: order._id,
        customerId: order.customerId,
        amount: body.amount,
        status: 'paid' as const,
        paymentMethod: body.paymentMethod,
        referenceNumber: body.referenceNumber,
        paidAt: new Date(),
        approvedBy: req.user!.id,
        notes: body.notes,
        createdBy: req.user!.id,
      };
      const payment = session
        ? (await Payment.create([payDoc], { session }))[0]
        : await Payment.create(payDoc);

      order.paidAmount = Number((order.paidAmount + body.amount).toFixed(2));
      if (order.paidAmount >= order.totalAmount) {
        order.paymentStatus = 'paid';
      } else if (body.paymentType === 'advance') {
        order.paymentStatus = 'advance_paid';
      } else {
        order.paymentStatus = 'partially_paid';
      }
      await order.save(session ? { session } : undefined);

      // Update any linked invoice
      const invQ = Invoice.findOne({ orderId: order._id, organizationId: orgId });
      if (session) invQ.session(session);
      const invoice = await invQ;
      if (invoice) {
        invoice.paidAmount = Math.min(invoice.totalAmount, invoice.paidAmount + body.amount);
        invoice.dueAmount = Math.max(0, invoice.totalAmount - invoice.paidAmount);
        invoice.status = invoice.dueAmount <= 0 ? 'paid' : 'partially_paid';
        await invoice.save(session ? { session } : undefined);
      }

      await recordAuditLog({
        organizationId: orgId,
        actorId: req.user!.id,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        action: 'CUSTOMER_PAYMENT_RECORDED',
        entityType: 'Payment',
        entityId: String(payment._id),
        summary: `Recorded ₹${body.amount} (${body.paymentType}) for ${order.orderNumber}`,
        session,
      });

      return { payment, order };
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// Generate Invoice for an Order
router.post('/invoices', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      orderId: z.string(),
      taxPercent: z.coerce.number().min(0).max(28).default(5),
      dueDate: z.string().optional(),
      notes: z.string().optional().default(''),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const order = await Order.findOne({ _id: body.orderId, organizationId: orgId })
      .populate('productId', 'name')
      .lean();
    if (!order) throw new AppError('Order not found', 404);

    const subtotal = order.totalAmount;
    const taxAmount = Number(((subtotal * body.taxPercent) / 100).toFixed(2));
    const totalAmount = Number((subtotal + taxAmount).toFixed(2));
    const dueAmount = Math.max(0, Number((totalAmount - order.paidAmount).toFixed(2)));
    const invoiceNumber = await generateSequenceCode(Invoice, orgId, 'INV', 'invoiceNumber');

    const prod = order.productId as unknown as { name?: string };
    const invoice = await Invoice.create({
      organizationId: orgId,
      invoiceNumber,
      orderId: order._id,
      customerId: order.customerId,
      subtotal,
      taxAmount,
      totalAmount,
      paidAmount: order.paidAmount,
      dueAmount,
      dueDate: body.dueDate ? new Date(body.dueDate) : new Date(Date.now() + 15 * 86400000),
      status: dueAmount <= 0 ? 'paid' : order.paidAmount > 0 ? 'partially_paid' : 'issued',
      lineItems: [
        {
          description: `${prod?.name || 'Manufactured Goods'} (${order.orderNumber})`,
          quantity: order.quantity,
          unitPrice: order.unitPrice,
          total: subtotal,
        },
      ],
      notes: body.notes,
    });

    res.status(201).json({ invoice });
  } catch (err) {
    next(err);
  }
});

// Record Operational Expense
router.post('/expenses', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      paymentType: z.enum(['operational', 'procurement']).default('operational'),
      amount: z.coerce.number().positive(),
      paymentMethod: z.enum(['upi', 'bank_transfer', 'cash', 'cheque']).default('bank_transfer'),
      notes: z.string().min(2),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;
    const paymentNumber = await generateSequenceCode(Payment, orgId, 'EXP', 'paymentNumber');

    const expense = await Payment.create({
      organizationId: orgId,
      paymentNumber,
      direction: 'expense',
      paymentType: body.paymentType,
      amount: body.amount,
      status: 'paid',
      paymentMethod: body.paymentMethod,
      paidAt: new Date(),
      approvedBy: req.user!.id,
      notes: body.notes,
      createdBy: req.user!.id,
    });
    res.status(201).json({ payment: expense });
  } catch (err) {
    next(err);
  }
});

export default router;
