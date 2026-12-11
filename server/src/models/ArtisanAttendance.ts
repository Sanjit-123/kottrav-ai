import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IArtisanAttendance extends Document {
  organizationId: Types.ObjectId;
  artisanId: Types.ObjectId;
  date: string; // YYYY-MM-DD
  checkInTime?: Date | null;
  checkOutTime?: Date | null;
  hoursWorked: number;
  status: 'present' | 'half_day' | 'absent' | 'leave';
  verifiedBy?: Types.ObjectId | null;
  verifiedAt?: Date | null;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const artisanAttendanceSchema = new Schema<IArtisanAttendance>(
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
    date: { type: String, required: true },
    checkInTime: { type: Date, default: null },
    checkOutTime: { type: Date, default: null },
    hoursWorked: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['present', 'half_day', 'absent', 'leave'],
      default: 'present',
    },
    verifiedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    verifiedAt: { type: Date, default: null },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

artisanAttendanceSchema.index({ organizationId: 1, artisanId: 1, date: 1 }, { unique: true });

export const ArtisanAttendance = mongoose.model<IArtisanAttendance>(
  'ArtisanAttendance',
  artisanAttendanceSchema
);
