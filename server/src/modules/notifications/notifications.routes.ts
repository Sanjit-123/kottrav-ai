import { Router } from 'express';
import { Notification } from '../../models/Notification';
import { authenticate, AuthUser, requireTenant } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';

const router = Router();

function buildVisibilityFilter(user: AuthUser) {
  const orgId = user.organizationId!;
  if (user.role === 'artisan') {
    return { organizationId: orgId, userId: user.id };
  }
  return {
    organizationId: orgId,
    $or: [
      { userId: user.id },
      { userId: null, targetRoles: user.role },
      { userId: null, targetRoles: { $size: 0 } },
    ],
  };
}

router.get('/', authenticate, requireTenant, async (req, res, next) => {
  try {
    const filter = buildVisibilityFilter(req.user!);

    const notifications = await Notification.find(filter).sort({ createdAt: -1 }).limit(60).lean();
    const unreadCount = notifications.filter(
      (n) => !n.isRead && !(n.readBy || []).map(String).includes(req.user!.id)
    ).length;

    res.json({ notifications, unreadCount });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/read', authenticate, requireTenant, async (req, res, next) => {
  try {
    const notif = await Notification.findOneAndUpdate(
      { _id: req.params.id, ...buildVisibilityFilter(req.user!) },
      { isRead: true, $addToSet: { readBy: req.user!.id } },
      { new: true }
    );
    if (!notif) throw new AppError('Notification not found', 404);
    res.json({ notification: notif });
  } catch (err) {
    next(err);
  }
});

router.post('/mark-all-read', authenticate, requireTenant, async (req, res, next) => {
  try {
    await Notification.updateMany(
      buildVisibilityFilter(req.user!),
      { isRead: true, $addToSet: { readBy: req.user!.id } }
    );
    res.json({ message: 'All notifications marked as read' });
  } catch (err) {
    next(err);
  }
});

export default router;
