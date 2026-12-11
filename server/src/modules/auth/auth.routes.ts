import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { z } from 'zod';
import { Organization } from '../../models/Organization';
import { User } from '../../models/User';
import { Artisan } from '../../models/Artisan';
import { authenticate, signToken } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';
import { recordAuditLog } from '../../utils/audit';
import { runInTransaction } from '../../utils/transaction';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

const registerOrgSchema = z.object({
  ownerName: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(8),
  password: z.string().min(6),
  organizationName: z.string().min(2),
  organizationType: z.string().min(2),
  manufacturingCategory: z.string().min(2),
  location: z.string().min(2),
  artisanCountEstimate: z.coerce.number().int().min(1).default(10),
  productsManufactured: z.union([z.array(z.string()), z.string()]).default([]),
});

const otpRequestSchema = z.object({
  phone: z.string().min(8),
});

const otpVerifySchema = z.object({
  phone: z.string().min(8),
  otp: z.string().min(4),
});

const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

const resetPasswordSchema = z.object({
  email: z.string().email(),
  resetToken: z.string().min(4),
  newPassword: z.string().min(6),
});

router.post('/login', async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const user = await User.findOne({ email: body.email.toLowerCase() });
    if (!user) {
      throw new AppError('Invalid email or password', 401);
    }
    const valid = await bcrypt.compare(body.password, user.passwordHash);
    if (!valid) {
      throw new AppError('Invalid email or password', 401);
    }
    if (user.status !== 'active') {
      throw new AppError('Account is inactive or suspended', 403);
    }

    let organization = null;
    if (user.role !== 'super_admin' && user.organizationId) {
      organization = await Organization.findById(user.organizationId).lean();
      if (!organization) {
        throw new AppError('Organization workspace not found', 403);
      }
      if (organization.status === 'suspended') {
        throw new AppError('Organization is suspended. Contact platform administrator.', 403);
      }
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = signToken({
      userId: String(user._id),
      role: user.role,
      organizationId: user.organizationId ? String(user.organizationId) : null,
    });

    res.json({
      token,
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        organizationId: user.organizationId ? String(user.organizationId) : null,
        artisanId: user.artisanId ? String(user.artisanId) : null,
        assignedClusters: user.assignedClusters || [],
        languagePreference: user.languagePreference,
      },
      organization,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/register', async (req, res, next) => {
  try {
    const body = registerOrgSchema.parse(req.body);
    const existing = await User.findOne({ email: body.email.toLowerCase() });
    if (existing) {
      throw new AppError('An account with this email already exists', 409);
    }

    const productsList = Array.isArray(body.productsManufactured)
      ? body.productsManufactured
      : body.productsManufactured
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

    const passwordHash = await bcrypt.hash(body.password, 10);

    const result = await runInTransaction(async (session) => {
      const orgPayload = {
        name: body.organizationName,
        organizationType: body.organizationType,
        manufacturingCategory: body.manufacturingCategory,
        location: body.location,
        contactEmail: body.email.toLowerCase(),
        contactPhone: body.phone,
        artisanCountEstimate: body.artisanCountEstimate,
        productsManufactured: productsList,
        status: 'approved' as const,
        clusters: ['Primary Cluster'],
      };

      const org = session
        ? (await Organization.create([orgPayload], { session }))[0]
        : await Organization.create(orgPayload);

      const userPayload = {
        organizationId: org._id,
        name: body.ownerName,
        email: body.email.toLowerCase(),
        phone: body.phone,
        passwordHash,
        role: 'owner' as const,
        status: 'active' as const,
      };

      const user = session
        ? (await User.create([userPayload], { session }))[0]
        : await User.create(userPayload);

      await recordAuditLog({
        organizationId: org._id,
        actorId: user._id,
        actorName: user.name,
        actorRole: user.role,
        action: 'ORGANIZATION_REGISTERED',
        entityType: 'Organization',
        entityId: String(org._id),
        summary: `Registered organization workspace ${org.name}`,
        newState: { organizationName: org.name, ownerEmail: user.email },
        session,
      });

      return { org, user };
    });

    const token = signToken({
      userId: String(result.user._id),
      role: result.user.role,
      organizationId: String(result.org._id),
    });

    res.status(201).json({
      token,
      user: {
        id: String(result.user._id),
        name: result.user.name,
        email: result.user.email,
        phone: result.user.phone,
        role: result.user.role,
        organizationId: String(result.org._id),
        artisanId: null,
        languagePreference: result.user.languagePreference,
      },
      organization: result.org,
    });
  } catch (err) {
    next(err);
  }
});

// OTP-ready Phone Authentication
router.post('/otp/request', async (req, res, next) => {
  try {
    const body = otpRequestSchema.parse(req.body);
    const user = await User.findOne({ phone: body.phone });
    if (!user) {
      throw new AppError('No user found with this phone number', 404);
    }
    const otpCode = '123456'; // Deterministic MVP OTP-ready code (SMS gateway pluggable)
    user.otpCode = otpCode;
    user.otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await user.save();

    res.json({
      message: 'OTP generated (MVP demo gateway ready)',
      demoOtp: otpCode,
      expiresInSeconds: 600,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/otp/verify', async (req, res, next) => {
  try {
    const body = otpVerifySchema.parse(req.body);
    const user = await User.findOne({ phone: body.phone });
    if (!user || !user.otpCode || user.otpCode !== body.otp) {
      throw new AppError('Invalid OTP code', 401);
    }
    if (user.otpExpiresAt && user.otpExpiresAt.getTime() < Date.now()) {
      throw new AppError('OTP has expired', 401);
    }

    user.otpCode = null;
    user.otpExpiresAt = null;
    user.lastLoginAt = new Date();
    await user.save();

    const organization = user.organizationId
      ? await Organization.findById(user.organizationId).lean()
      : null;

    const token = signToken({
      userId: String(user._id),
      role: user.role,
      organizationId: user.organizationId ? String(user.organizationId) : null,
    });

    res.json({
      token,
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        organizationId: user.organizationId ? String(user.organizationId) : null,
        artisanId: user.artisanId ? String(user.artisanId) : null,
        assignedClusters: user.assignedClusters || [],
        languagePreference: user.languagePreference,
      },
      organization,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/forgot-password', async (req, res, next) => {
  try {
    const body = forgotPasswordSchema.parse(req.body);
    const user = await User.findOne({ email: body.email.toLowerCase() });
    if (!user) {
      res.json({ message: 'If an account exists, a reset token has been generated.' });
      return;
    }

    const resetToken = crypto.randomBytes(4).toString('hex').toUpperCase();
    user.resetToken = resetToken;
    user.resetTokenExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();

    res.json({
      message: 'Password reset token generated (MVP demo mode)',
      demoResetToken: resetToken,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/reset-password', async (req, res, next) => {
  try {
    const body = resetPasswordSchema.parse(req.body);
    const user = await User.findOne({
      email: body.email.toLowerCase(),
      resetToken: body.resetToken,
    });
    if (!user || !user.resetTokenExpiresAt || user.resetTokenExpiresAt.getTime() < Date.now()) {
      throw new AppError('Invalid or expired password reset token', 400);
    }

    user.passwordHash = await bcrypt.hash(body.newPassword, 10);
    user.resetToken = null;
    user.resetTokenExpiresAt = null;
    await user.save();

    res.json({ message: 'Password updated successfully' });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticate, async (req, res, next) => {
  try {
    const user = await User.findById(req.user!.id).select('-passwordHash -otpCode -resetToken').lean();
    const organization = req.user!.organizationId
      ? await Organization.findById(req.user!.organizationId).lean()
      : null;
    const artisan = req.user!.artisanId
      ? await Artisan.findById(req.user!.artisanId).lean()
      : null;

    res.json({ user, organization, artisan });
  } catch (err) {
    next(err);
  }
});

router.patch('/preferences', authenticate, async (req, res, next) => {
  try {
    const schema = z.object({
      languagePreference: z.enum(['en', 'ta']),
    });
    const body = schema.parse(req.body);
    const user = await User.findByIdAndUpdate(
      req.user!.id,
      { languagePreference: body.languagePreference },
      { new: true }
    ).select('-passwordHash');
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

export default router;
