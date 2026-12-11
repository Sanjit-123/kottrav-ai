import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IArtisanQuery extends Document {
  organizationId: Types.ObjectId;
  artisanId: Types.ObjectId;
  batchId?: Types.ObjectId | null;
  subject: string;
  message: string;
  status: 'open' | 'in_review' | 'resolved';
  response?: string;
  respondedBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const artisanQuerySchema = new Schema<IArtisanQuery>(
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
    subject: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['open', 'in_review', 'resolved'],
      default: 'open',
    },
    response: { type: String, default: '' },
    respondedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

export const ArtisanQuery = mongoose.model<IArtisanQuery>('ArtisanQuery', artisanQuerySchema);
