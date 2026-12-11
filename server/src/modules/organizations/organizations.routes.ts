import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { Organization } from '../../models/Organization';
import { User } from '../../models/User';
import { Order } from '../../models/Order';
import { Artisan } from '../../models/Artisan';
import { authenticate, requireRole, requireTenant } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';
import { recordAuditLog } from '../../utils/audit';

const router = Router();

// Super Admin: Platform overview & all organizations
router.get('/platform/overview', authenticate, requireRole('super_admin'), async (_req, res, next) => {
  try {
    const [orgs, totalUsers, totalOrders, totalArtisans, revenueAgg] = await Promise.all([
      Organization.find().sort({ createdAt: -1 }).lean(),
      User.countDocuments({ role: { $ne: 'super_admin' } }),
      Order.countDocuments(),
      Artisan.countDocuments(),
      Order.aggregate([
        { $match: { status: { $ne: 'cancelled' } } },
        { $group: { _id: '$organizationId', totalRevenue: { $sum: '$totalAmount' }, orderCount: { $sum: 1 } } },
      ]),
    ]);

    const revMap = new Map(revenueAgg.map((r) => [String(r._id), r]));
    const artisanAgg = await Artisan.aggregate([
      {
        $group: {
          _id: '$organizationId',
          count: { $sum: 1 },
          avgRating: { $avg: '$currentRating' },
        },
      },
    ]);
    const artMap = new Map(artisanAgg.map((a) => [String(a._id), a]));

    const organizations = orgs.map((org) => {
      const idStr = String(org._id);
      const rev = revMap.get(idStr);
      const art = artMap.get(idStr);
      return {
        ...org,
        metrics: {
          orderCount: rev?.orderCount || 0,
          totalRevenue: rev?.totalRevenue || 0,
          artisanCount: art?.count || 0,
          avgArtisanRating: art?.avgRating ? Number(art.avgRating.toFixed(1)) : 0,
        },
      };
    });

    const totalPlatformRevenue = organizations.reduce((s, o) => s + o.metrics.totalRevenue, 0);

    res.json({
      summary: {
        totalOrganizations: orgs.length,
        approvedOrganizations: orgs.filter((o) => o.status === 'approved').length,
        suspendedOrganizations: orgs.filter((o) => o.status === 'suspended').length,
        totalUsers,
        totalOrders,
        totalArtisans,
        totalPlatformRevenue,
      },
      organizations,
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/platform/organizations/:id/status', authenticate, requireRole('super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      status: z.enum(['pending', 'approved', 'suspended']),
      subscriptionTier: z.enum(['starter', 'growth', 'enterprise']).optional(),
    });
    const body = schema.parse(req.body);
    const org = await Organization.findById(req.params.id);
    if (!org) throw new AppError('Organization not found', 404);

    const prevStatus = org.status;
    org.status = body.status;
    if (body.subscriptionTier) org.subscriptionTier = body.subscriptionTier;
    await org.save();

    await recordAuditLog({
      organizationId: org._id,
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'ORGANIZATION_STATUS_UPDATED',
      entityType: 'Organization',
      entityId: String(org._id),
      summary: `Super Admin changed ${org.name} status from ${prevStatus} to ${org.status}`,
      previousState: { status: prevStatus },
      newState: { status: org.status, subscriptionTier: org.subscriptionTier },
    });

    res.json({ organization: org });
  } catch (err) {
    next(err);
  }
});

router.get('/platform/users', authenticate, requireRole('super_admin'), async (_req, res, next) => {
  try {
    const users = await User.find()
      .select('-passwordHash -otpCode -resetToken')
      .populate('organizationId', 'name status')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ users });
  } catch (err) {
    next(err);
  }
});

// Tenant Owner: Current Organization Settings & Team Users
router.get('/current', authenticate, requireTenant, async (req, res, next) => {
  try {
    const organization = await Organization.findById(req.user!.organizationId).lean();
    if (!organization) throw new AppError('Organization not found', 404);
    res.json({ organization });
  } catch (err) {
    next(err);
  }
});

router.patch('/current', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2).optional(),
      location: z.string().min(2).optional(),
      contactPhone: z.string().min(8).optional(),
      manufacturingCategory: z.string().optional(),
      clusters: z.array(z.string()).optional(),
      settings: z
        .object({
          currency: z.string().optional(),
          defaultLanguage: z.enum(['en', 'ta']).optional(),
          qualityThresholdPercent: z.number().min(50).max(100).optional(),
          allowShortageOverride: z.boolean().optional(),
        })
        .optional(),
    });
    const body = schema.parse(req.body);
    const org = await Organization.findById(req.user!.organizationId);
    if (!org) throw new AppError('Organization not found', 404);

    if (body.name) org.name = body.name;
    if (body.location) org.location = body.location;
    if (body.contactPhone) org.contactPhone = body.contactPhone;
    if (body.manufacturingCategory) org.manufacturingCategory = body.manufacturingCategory;
    if (body.clusters) org.clusters = body.clusters;
    if (body.settings) {
      org.settings = { ...org.settings, ...body.settings };
    }
    await org.save();

    res.json({ organization: org });
  } catch (err) {
    next(err);
  }
});

router.get('/users', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const users = await User.find({ organizationId: req.user!.organizationId })
      .select('-passwordHash -otpCode -resetToken')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ users });
  } catch (err) {
    next(err);
  }
});

router.post('/users', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2),
      email: z.string().email(),
      phone: z.string().min(8),
      password: z.string().min(6),
      role: z.enum(['owner', 'manager', 'cluster_head', 'supervisor']),
      assignedClusters: z.array(z.string()).default([]),
    });
    const body = schema.parse(req.body);
    const exists = await User.findOne({ email: body.email.toLowerCase() });
    if (exists) throw new AppError('Email already exists', 409);

    const passwordHash = await bcrypt.hash(body.password, 10);
    const user = await User.create({
      organizationId: req.user!.organizationId,
      name: body.name,
      email: body.email.toLowerCase(),
      phone: body.phone,
      passwordHash,
      role: body.role,
      assignedClusters: body.assignedClusters,
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'TEAM_USER_CREATED',
      entityType: 'User',
      entityId: String(user._id),
      summary: `Added ${body.role} user ${user.name} (${user.email})`,
    });

    res.status(201).json({
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        assignedClusters: user.assignedClusters || [],
        status: user.status,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
