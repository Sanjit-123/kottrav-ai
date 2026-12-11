import { Router } from 'express';
import { z } from 'zod';
import { Customer } from '../../models/Customer';
import { authenticate, requireRole, requireTenant } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';

const router = Router();

const customerSchema = z.object({
  name: z.string().min(2),
  type: z
    .enum(['individual', 'retail', 'wholesaler', 'corporate', 'ecommerce', 'government', 'exporter'])
    .default('individual'),
  contactPerson: z.string().optional().default(''),
  email: z.string().optional().default(''),
  phone: z.string().min(6),
  address: z.string().min(2),
  city: z.string().optional().default(''),
  state: z.string().optional().default(''),
  gstNumber: z.string().optional().default(''),
  notes: z.string().optional().default(''),
});

router.get('/', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const filter: Record<string, unknown> = { organizationId: req.user!.organizationId };
    if (req.query.type && req.query.type !== 'all') {
      if (req.query.type === 'enterprise') {
        filter.type = { $ne: 'individual' };
      } else {
        filter.type = req.query.type;
      }
    }
    const customers = await Customer.find(filter).sort({ createdAt: -1 }).lean();
    res.json({ customers });
  } catch (err) {
    next(err);
  }
});

router.post('/', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const body = customerSchema.parse(req.body);
    const customer = await Customer.create({
      ...body,
      organizationId: req.user!.organizationId,
    });
    res.status(201).json({ customer });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const body = customerSchema.partial().parse(req.body);
    const customer = await Customer.findOneAndUpdate(
      { _id: req.params.id, organizationId: req.user!.organizationId },
      body,
      { new: true }
    );
    if (!customer) throw new AppError('Customer not found', 404);
    res.json({ customer });
  } catch (err) {
    next(err);
  }
});

export default router;
