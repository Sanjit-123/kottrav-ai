import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IProductionPlan extends Document {
  organizationId: Types.ObjectId;
  planNumber: string;
  orderId: Types.ObjectId;
  productId: Types.ObjectId;
  totalQuantity: number;
  deadline: Date;
  requiredSkills: string[];
  status: 'draft' | 'allocated' | 'active' | 'completed' | 'cancelled';
  capacityStatus: 'sufficient' | 'insufficient';
  totalAvailableCapacity: number;
  algorithmVersion: string;
  notes?: string;
  createdBy: Types.ObjectId;
  approvedBy?: Types.ObjectId | null;
  approvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const productionPlanSchema = new Schema<IProductionPlan>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    planNumber: { type: String, required: true, trim: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    totalQuantity: { type: Number, required: true, min: 1 },
    deadline: { type: Date, required: true },
    requiredSkills: [{ type: String }],
    status: {
      type: String,
      enum: ['draft', 'allocated', 'active', 'completed', 'cancelled'],
      default: 'draft',
    },
    capacityStatus: {
      type: String,
      enum: ['sufficient', 'insufficient'],
      default: 'sufficient',
    },
    totalAvailableCapacity: { type: Number, default: 0 },
    algorithmVersion: { type: String, default: 'v1.0-weighted-capacity' },
    notes: { type: String, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date },
  },
  { timestamps: true }
);

productionPlanSchema.index({ organizationId: 1, planNumber: 1 }, { unique: true });

export const ProductionPlan = mongoose.model<IProductionPlan>('ProductionPlan', productionPlanSchema);
