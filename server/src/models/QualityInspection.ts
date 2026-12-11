import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IQualityChecklistItem {
  item: string;
  passed: boolean;
  notes?: string;
}

export interface IQualityInspection extends Document {
  organizationId: Types.ObjectId;
  inspectionNumber: string;
  orderId: Types.ObjectId;
  batchId: Types.ObjectId;
  inspectorId: Types.ObjectId;
  artisanId: Types.ObjectId;
  inspectedQuantity: number;
  approvedQuantity: number;
  rejectedQuantity: number;
  acceptanceRate: number;
  checklist: IQualityChecklistItem[];
  defectCategory: string;
  defectSeverity: 'none' | 'minor' | 'major' | 'critical';
  reworkRequired: boolean;
  reworkStatus: 'none' | 'assigned' | 'in_progress' | 'completed';
  reworkAssignedTo?: Types.ObjectId | null;
  photos: string[];
  finalDecision: 'approved' | 'partial_rework' | 'rejected';
  supervisorFeedbackScore: number; // 0-100
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const qualityInspectionSchema = new Schema<IQualityInspection>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    inspectionNumber: { type: String, required: true, trim: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    batchId: { type: Schema.Types.ObjectId, ref: 'ProductionBatch', required: true, index: true },
    inspectorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    artisanId: { type: Schema.Types.ObjectId, ref: 'Artisan', required: true },
    inspectedQuantity: { type: Number, required: true, min: 1 },
    approvedQuantity: { type: Number, required: true, min: 0 },
    rejectedQuantity: { type: Number, required: true, min: 0 },
    acceptanceRate: { type: Number, required: true, min: 0, max: 100 },
    checklist: [
      {
        item: { type: String, required: true },
        passed: { type: Boolean, required: true },
        notes: { type: String, default: '' },
      },
    ],
    defectCategory: { type: String, default: 'None' },
    defectSeverity: {
      type: String,
      enum: ['none', 'minor', 'major', 'critical'],
      default: 'none',
    },
    reworkRequired: { type: Boolean, default: false },
    reworkStatus: {
      type: String,
      enum: ['none', 'assigned', 'in_progress', 'completed'],
      default: 'none',
    },
    reworkAssignedTo: { type: Schema.Types.ObjectId, ref: 'Artisan', default: null },
    photos: [{ type: String }],
    finalDecision: {
      type: String,
      enum: ['approved', 'partial_rework', 'rejected'],
      required: true,
    },
    supervisorFeedbackScore: { type: Number, default: 90, min: 0, max: 100 },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

qualityInspectionSchema.index({ organizationId: 1, inspectionNumber: 1 }, { unique: true });

export const QualityInspection = mongoose.model<IQualityInspection>(
  'QualityInspection',
  qualityInspectionSchema
);
