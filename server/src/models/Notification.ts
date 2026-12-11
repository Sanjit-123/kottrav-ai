import mongoose, { Document, Schema, Types } from 'mongoose';

export type NotificationType =
  | 'bulk_order'
  | 'order_confirmed'
  | 'low_inventory'
  | 'procurement'
  | 'assignment'
  | 'delay'
  | 'quality_rejection'
  | 'payment'
  | 'rating'
  | 'shipment';

export interface INotification extends Document {
  organizationId: Types.ObjectId;
  userId?: Types.ObjectId | null;
  targetRoles: string[];
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  isRead: boolean;
  readBy: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    targetRoles: [{ type: String }],
    type: {
      type: String,
      enum: [
        'bulk_order',
        'order_confirmed',
        'low_inventory',
        'procurement',
        'assignment',
        'delay',
        'quality_rejection',
        'payment',
        'rating',
        'shipment',
      ],
      required: true,
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    link: { type: String, default: '' },
    isRead: { type: Boolean, default: false },
    readBy: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  },
  { timestamps: true }
);

notificationSchema.index({ organizationId: 1, createdAt: -1 });

export const Notification = mongoose.model<INotification>('Notification', notificationSchema);
