import { Router } from 'express';
import { AuditLog } from '../../models/AuditLog';
import { authenticate, requireRole, requireTenant } from '../../middleware/auth';

const router = Router();

router.get('/', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const logs = await AuditLog.find({ organizationId: req.user!.organizationId })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

export default router;
