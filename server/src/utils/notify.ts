import { ClientSession, Types } from 'mongoose';
import { Notification, NotificationType } from '../models/Notification';

export interface NotifyInput {
  organizationId: Types.ObjectId | string;
  userId?: Types.ObjectId | string | null;
  targetRoles?: string[];
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  session?: ClientSession | null;
}

export async function createNotification(input: NotifyInput): Promise<void> {
  const doc = {
    organizationId: input.organizationId,
    userId: input.userId || null,
    targetRoles: input.targetRoles || ['owner', 'supervisor'],
    type: input.type,
    title: input.title,
    message: input.message,
    link: input.link || '',
  };

  if (input.session) {
    await Notification.create([doc], { session: input.session });
  } else {
    await Notification.create(doc);
  }
}
