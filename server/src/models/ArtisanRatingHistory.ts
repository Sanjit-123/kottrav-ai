import mongoose, { Document, Schema, Types } from 'mongoose';
import { IRatingComponents } from './Artisan';

export interface IArtisanRatingHistory extends Document {
  organizationId: Types.ObjectId;
  artisanId: Types.ObjectId;
  batchId?: Types.ObjectId | null;
  previousRating: number;
  overallRating: number;
  components: IRatingComponents;
  reason: string;
  isManualAdjustment: boolean;
  adjustedBy?: Types.ObjectId | null;
  disputeStatus: 'none' | 'raised' | 'resolved' | 'dismissed';
  disputeNote?: string;
  disputeResolution?: string;
  createdAt: Date;
  updatedAt: Date;
}

const artisanRatingHistorySchema = new Schema<IArtisanRatingHistory>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    artisanId: {
      type: Schema.Types.ObjectId,
      ref: 'Artisan',
      required: true,
      index: true,
    },
    batchId: { type: Schema.Types.ObjectId, ref: 'ProductionBatch', default: null },
    previousRating: { type: Number, required: true },
    overallRating: { type: Number, required: true, min: 0, max: 100 },
    components: {
      quality: { type: Number, required: true },
      delivery: { type: Number, required: true },
      efficiency: { type: Number, required: true },
      completion: { type: Number, required: true },
      feedback: { type: Number, required: true },
    },
    reason: { type: String, required: true },
    isManualAdjustment: { type: Boolean, default: false },
    adjustedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    disputeStatus: {
      type: String,
      enum: ['none', 'raised', 'resolved', 'dismissed'],
      default: 'none',
    },
    disputeNote: { type: String, default: '' },
    disputeResolution: { type: String, default: '' },
  },
  { timestamps: true }
);

export const ArtisanRatingHistory = mongoose.model<IArtisanRatingHistory>(
  'ArtisanRatingHistory',
  artisanRatingHistorySchema
);
