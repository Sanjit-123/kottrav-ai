import mongoose, { Document, Schema, Types } from 'mongoose';

export type UserRole =
  | 'super_admin'
  | 'owner'
  | 'manager'
  | 'cluster_head'
  | 'supervisor'
  | 'artisan';

export interface IUser extends Document {
  organizationId?: Types.ObjectId | null;
  artisanId?: Types.ObjectId | null;
  assignedClusters: string[];
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  role: UserRole;
  status: 'active' | 'inactive' | 'suspended';
  languagePreference: 'en' | 'ta';
  otpCode?: string | null;
  otpExpiresAt?: Date | null;
  resetToken?: string | null;
  resetTokenExpiresAt?: Date | null;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
      index: true,
    },
    artisanId: {
      type: Schema.Types.ObjectId,
      ref: 'Artisan',
      default: null,
    },
    assignedClusters: [{ type: String, trim: true }],
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true },
    role: {
      type: String,
      enum: ['super_admin', 'owner', 'manager', 'cluster_head', 'supervisor', 'artisan'],
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['active', 'inactive', 'suspended'],
      default: 'active',
    },
    languagePreference: {
      type: String,
      enum: ['en', 'ta'],
      default: 'en',
    },
    otpCode: { type: String, default: null },
    otpExpiresAt: { type: Date, default: null },
    resetToken: { type: String, default: null },
    resetTokenExpiresAt: { type: Date, default: null },
    lastLoginAt: { type: Date },
  },
  { timestamps: true }
);

export const User = mongoose.model<IUser>('User', userSchema);
