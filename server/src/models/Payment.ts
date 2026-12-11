import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IPayment extends Document {
  organizationId: Types.ObjectId;
  paymentNumber: string;
  direction: 'customer_inbound' | 'artisan_outbound' | 'expense';
  paymentType:
    | 'advance'
    | 'partial'
    | 'milestone'
    | 'final'
    | 'piece_rate'
    | 'daily_wage'
    | 'batch_based'
    | 'procurement'
    | 'operational';
  orderId?: Types.ObjectId | null;
  batchId?: Types.ObjectId | null;
  customerId?: Types.ObjectId | null;
  artisanId?: Types.ObjectId | null;
  supplierId?: Types.ObjectId | null;
  invoiceId?: Types.ObjectId | null;
  verifiedUnits: number;
  ratePerUnit: number;
  amount: number;
  status: 'pending' | 'approved' | 'paid' | 'cancelled';
  paymentMethod: 'upi' | 'bank_transfer' | 'cash' | 'cheque';
  referenceNumber?: string;
  paidAt?: Date | null;
  approvedBy?: Types.ObjectId | null;
  notes?: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    paymentNumber: { type: String, required: true, trim: true },
    direction: {
      type: String,
      enum: ['customer_inbound', 'artisan_outbound', 'expense'],
      required: true,
      index: true,
    },
    paymentType: {
      type: String,
      enum: [
        'advance',
        'partial',
        'milestone',
        'final',
        'piece_rate',
        'daily_wage',
        'batch_based',
        'procurement',
        'operational',
      ],
      required: true,
    },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', default: null },
    batchId: { type: Schema.Types.ObjectId, ref: 'ProductionBatch', default: null },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', default: null },
    artisanId: { type: Schema.Types.ObjectId, ref: 'Artisan', default: null, index: true },
    supplierId: { type: Schema.Types.ObjectId, ref: 'Supplier', default: null },
    invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', default: null },
    verifiedUnits: { type: Number, default: 0, min: 0 },
    ratePerUnit: { type: Number, default: 0, min: 0 },
    amount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['pending', 'approved', 'paid', 'cancelled'],
      default: 'pending',
      index: true,
    },
    paymentMethod: {
      type: String,
      enum: ['upi', 'bank_transfer', 'cash', 'cheque'],
      default: 'bank_transfer',
    },
    referenceNumber: { type: String, default: '' },
    paidAt: { type: Date, default: null },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    notes: { type: String, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

paymentSchema.index({ organizationId: 1, paymentNumber: 1 }, { unique: true });

export const Payment = mongoose.model<IPayment>('Payment', paymentSchema);
