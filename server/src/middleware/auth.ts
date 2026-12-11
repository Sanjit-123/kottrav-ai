import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { Organization } from '../models/Organization';
import { User, UserRole } from '../models/User';

export interface AuthUser {
  id: string;
  organizationId: string | null;
  artisanId: string | null;
  assignedClusters: string[];
  name: string;
  email: string;
  role: UserRole;
  languagePreference: 'en' | 'ta';
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export interface JwtPayload {
  userId: string;
  role: UserRole;
  organizationId: string | null;
}

export function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const token =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : (req.query.token as string | undefined);

    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const decoded = jwt.verify(token, env.jwtSecret) as JwtPayload;
    const user = await User.findById(decoded.userId).select('-passwordHash').lean();

    if (!user || user.status !== 'active') {
      res.status(401).json({ error: 'Invalid or inactive user session' });
      return;
    }

    if (user.role !== 'super_admin') {
      if (!user.organizationId) {
        res.status(403).json({ error: 'User is not assigned to an organization' });
        return;
      }
      const org = await Organization.findById(user.organizationId).lean();
      if (!org) {
        res.status(403).json({ error: 'Organization not found' });
        return;
      }
      if (org.status === 'suspended') {
        res.status(403).json({ error: 'Organization is suspended. Contact platform administrator.' });
        return;
      }
    }

    req.user = {
      id: String(user._id),
      organizationId: user.organizationId ? String(user.organizationId) : null,
      artisanId: user.artisanId ? String(user.artisanId) : null,
      assignedClusters: user.assignedClusters || [],
      name: user.name,
      email: user.email,
      role: user.role,
      languagePreference: user.languagePreference || 'en',
    };

    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied. Required role: ${roles.join(' or ')}`,
      });
      return;
    }
    next();
  };
}

export function requireTenant(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  if (req.user.role === 'super_admin') {
    const requestedOrgId =
      (req.headers['x-organization-id'] as string | undefined) ||
      (req.query.organizationId as string | undefined);
    if (requestedOrgId) {
      req.user.organizationId = requestedOrgId;
      next();
      return;
    }
    res.status(400).json({ error: 'Super Admin must specify organizationId for tenant-scoped endpoint' });
    return;
  }

  if (!req.user.organizationId) {
    res.status(403).json({ error: 'Organization workspace required' });
    return;
  }

  // Enforce strict multi-tenant isolation: reject cross-tenant attempts in body/query
  const bodyOrgId = req.body && typeof req.body === 'object' ? req.body.organizationId : undefined;
  if (bodyOrgId && String(bodyOrgId) !== req.user.organizationId) {
    res.status(403).json({ error: 'Cross-organization access denied' });
    return;
  }
  const queryOrgId = req.query.organizationId as string | undefined;
  if (queryOrgId && queryOrgId !== req.user.organizationId) {
    res.status(403).json({ error: 'Cross-organization access denied' });
    return;
  }

  next();
}
