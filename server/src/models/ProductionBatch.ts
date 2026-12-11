import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IBatchMaterialConsumption {
  rawMaterialId: Types.ObjectId;
  materialName: string;
  quantity: number;
  unit: string;
  recordedAt: Date;
}

export interface IProductionBatch extends Document {
  organizationId: Types.ObjectId;
  batchNumber: string;
  orderId: Types.ObjectId;
  productionPlanId?: Types.ObjectId | null;
  productId: Types.ObjectId;
  supervisorId?: Types.ObjectId | null;
  artisanId: Types.ObjectId;
  allocatedQuantity: number;
  completedQuantity: number;
  verifiedQuantity: number;
  approvedQuantity: number;
  rejectedQuantity: number;
  expectedCompletionDate: Date;
  actualCompletionDate?: Date | null;
  status:
    | 'pending'
    | 'in_progress'
    | 'pending_verification'
    | 'verified'
    | 'quality_checked'
    | 'rework_required'
    | 'completed';
  qualityStatus: 'pending' | 'passed' | 'partial' | 'failed';
  materialConsumed: IBatchMaterialConsumption[];
  delayReason: 'none' | 'material_shortage' | 'customer_change' | 'artisan_delay' | 'equipment' | 'other';
  delayNotes?: string;
  verifiedBy?: Types.ObjectId | null;
  verifiedAt?: Date | null;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const productionBatchSchema = new Schema<IProductionBatch>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    batchNumber: { type: String, required: true, trim: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    productionPlanId: { type: Schema.Types.ObjectId, ref: 'ProductionPlan', default: null },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    supervisorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    artisanId: { type: Schema.Types.ObjectId, ref: 'Artisan', required: true, index: true },
    allocatedQuantity: { type: Number, required: true, min: 1 },
    completedQuantity: { type: Number, default: 0, min: 0 },
    verifiedQuantity: { type: Number, default: 0, min: 0 },
    approvedQuantity: { type: Number, default: 0, min: 0 },
    rejectedQuantity: { type: Number, default: 0, min: 0 },
    expectedCompletionDate: { type: Date, required: true },
    actualCompletionDate: { type: Date, default: null },
    status: {
      type: String,
      enum: [
        'pending',
        'in_progress',
        'pending_verification',
        'verified',
        'quality_checked',
        'rework_required',
        'completed',
      ],
      default: 'pending',
      index: true,
    },
    qualityStatus: {
      type: String,
      enum: ['pending', 'passed', 'partial', 'failed'],
      default: 'pending',
    },
    materialConsumed: [
      {
        rawMaterialId: { type: Schema.Types.ObjectId, ref: 'RawMaterial', required: true },
        materialName: { type: String, required: true },
        quantity: { type: Number, required: true, min: 0 },
        unit: { type: String, required: true },
        recordedAt: { type: Date, default: Date.now },
      },
    ],
    delayReason: {
      type: String,
      enum: ['none', 'material_shortage', 'customer_change', 'artisan_delay', 'equipment', 'other'],
      default: 'none',
    },
    delayNotes: { type: String, default: '' },
    verifiedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    verifiedAt: { type: Date, default: null },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

productionBatchSchema.index({ organizationId: 1, batchNumber: 1 }, { unique: true });

export const ProductionBatch = mongoose.model<IProductionBatch>(
  'ProductionBatch',
  productionBatchSchema
);
