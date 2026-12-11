import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IArtisanAssignment extends Document {
  organizationId: Types.ObjectId;
  orderId: Types.ObjectId;
  productionPlanId?: Types.ObjectId | null;
  batchId: Types.ObjectId;
  artisanId: Types.ObjectId;
  requiredSkills: string[];
  allocatedQuantity: number;
  completedQuantity: number;
  verifiedQuantity: number;
  approvedQuantity: number;
  rejectedQuantity: number;
  status: 'assigned' | 'accepted' | 'in_progress' | 'submitted' | 'verified' | 'completed' | 'reallocated';
  allocationWeight: number;
  allocationPercentage: number;
  ratingSnapshot: number;
  capacitySnapshot: number;
  algorithmVersion: string;
  isManualOverride: boolean;
  overrideReason?: string;
  expectedCompletionDate: Date;
  acceptedAt?: Date | null;
  completedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const artisanAssignmentSchema = new Schema<IArtisanAssignment>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    productionPlanId: { type: Schema.Types.ObjectId, ref: 'ProductionPlan', default: null },
    batchId: { type: Schema.Types.ObjectId, ref: 'ProductionBatch', required: true, index: true },
    artisanId: { type: Schema.Types.ObjectId, ref: 'Artisan', required: true, index: true },
    requiredSkills: [{ type: String }],
    allocatedQuantity: { type: Number, required: true, min: 1 },
    completedQuantity: { type: Number, default: 0, min: 0 },
    verifiedQuantity: { type: Number, default: 0, min: 0 },
    approvedQuantity: { type: Number, default: 0, min: 0 },
    rejectedQuantity: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['assigned', 'accepted', 'in_progress', 'submitted', 'verified', 'completed', 'reallocated'],
      default: 'assigned',
    },
    allocationWeight: { type: Number, required: true },
    allocationPercentage: { type: Number, required: true },
    ratingSnapshot: { type: Number, required: true },
    capacitySnapshot: { type: Number, required: true },
    algorithmVersion: { type: String, default: 'v1.0-weighted-capacity' },
    isManualOverride: { type: Boolean, default: false },
    overrideReason: { type: String, default: '' },
    expectedCompletionDate: { type: Date, required: true },
    acceptedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const ArtisanAssignment = mongoose.model<IArtisanAssignment>(
  'ArtisanAssignment',
  artisanAssignmentSchema
);
