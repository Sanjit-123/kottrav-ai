import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IRatingComponents {
  quality: number;
  delivery: number;
  efficiency: number;
  completion: number;
  feedback: number;
}

export interface IArtisan extends Document {
  organizationId: Types.ObjectId;
  userId?: Types.ObjectId | null;
  artisanCode: string;
  name: string;
  phone: string;
  location: string;
  clusterName: string;
  profilePhoto?: string;
  experienceYears: number;
  categories: string[];
  maxCapacity: number;
  currentCommittedLoad: number;
  availability: 'available' | 'busy' | 'unavailable' | 'suspended';
  paymentPreference: 'piece_rate' | 'daily_wage' | 'batch_based';
  defaultPieceRate: number;
  dailyWageRate: number;
  currentRating: number;
  ratingComponents: IRatingComponents;
  isProvisional: boolean;
  completedOrdersCount: number;
  totalAssignedUnits: number;
  totalCompletedUnits: number;
  totalApprovedUnits: number;
  totalRejectedUnits: number;
  onTimeDeliveriesCount: number;
  totalDeliveriesCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const artisanSchema = new Schema<IArtisan>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    artisanCode: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    location: { type: String, required: true, trim: true },
    clusterName: { type: String, default: 'Main Cluster', trim: true },
    profilePhoto: { type: String, default: '' },
    experienceYears: { type: Number, default: 1, min: 0 },
    categories: [{ type: String, trim: true }],
    maxCapacity: { type: Number, required: true, min: 1 },
    currentCommittedLoad: { type: Number, default: 0, min: 0 },
    availability: {
      type: String,
      enum: ['available', 'busy', 'unavailable', 'suspended'],
      default: 'available',
      index: true,
    },
    paymentPreference: {
      type: String,
      enum: ['piece_rate', 'daily_wage', 'batch_based'],
      default: 'piece_rate',
    },
    defaultPieceRate: { type: Number, default: 25, min: 0 },
    dailyWageRate: { type: Number, default: 550, min: 0 },
    currentRating: { type: Number, default: 75, min: 0, max: 100 },
    ratingComponents: {
      quality: { type: Number, default: 75, min: 0, max: 100 },
      delivery: { type: Number, default: 75, min: 0, max: 100 },
      efficiency: { type: Number, default: 75, min: 0, max: 100 },
      completion: { type: Number, default: 75, min: 0, max: 100 },
      feedback: { type: Number, default: 75, min: 0, max: 100 },
    },
    isProvisional: { type: Boolean, default: true },
    completedOrdersCount: { type: Number, default: 0 },
    totalAssignedUnits: { type: Number, default: 0 },
    totalCompletedUnits: { type: Number, default: 0 },
    totalApprovedUnits: { type: Number, default: 0 },
    totalRejectedUnits: { type: Number, default: 0 },
    onTimeDeliveriesCount: { type: Number, default: 0 },
    totalDeliveriesCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

artisanSchema.index({ organizationId: 1, artisanCode: 1 }, { unique: true });

export const Artisan = mongoose.model<IArtisan>('Artisan', artisanSchema);
