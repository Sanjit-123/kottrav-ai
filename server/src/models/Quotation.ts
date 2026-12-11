import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IQuotation extends Document {
  organizationId: Types.ObjectId;
  quotationNumber: string;
  customerId: Types.ObjectId;
  orderId?: Types.ObjectId | null;
  productId: Types.ObjectId;
  quantity: number;
  unitSellingPrice: number;
  totalSellingPrice: number;
  costs: {
    materialCost: number;
    artisanWages: number;
    packagingCost: number;
    transportationCost: number;
    operationalExpenses: number;
    otherCosts: number;
  };
  totalManufacturingCost: number;
  grossContribution: number;
  marginPercent: number;
  status: 'draft' | 'sent' | 'approved' | 'rejected' | 'converted';
  validUntil?: Date;
  notes?: string;
  approvedBy?: Types.ObjectId | null;
  approvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const quotationSchema = new Schema<IQuotation>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    quotationNumber: { type: String, required: true, trim: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', default: null },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    quantity: { type: Number, required: true, min: 1 },
    unitSellingPrice: { type: Number, required: true, min: 0 },
    totalSellingPrice: { type: Number, required: true, min: 0 },
    costs: {
      materialCost: { type: Number, required: true, min: 0 },
      artisanWages: { type: Number, required: true, min: 0 },
      packagingCost: { type: Number, required: true, min: 0 },
      transportationCost: { type: Number, required: true, min: 0 },
      operationalExpenses: { type: Number, required: true, min: 0 },
      otherCosts: { type: Number, default: 0, min: 0 },
    },
    totalManufacturingCost: { type: Number, required: true, min: 0 },
    grossContribution: { type: Number, required: true },
    marginPercent: { type: Number, required: true },
    status: {
      type: String,
      enum: ['draft', 'sent', 'approved', 'rejected', 'converted'],
      default: 'draft',
    },
    validUntil: { type: Date },
    notes: { type: String, default: '' },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date },
  },
  { timestamps: true }
);

quotationSchema.index({ organizationId: 1, quotationNumber: 1 }, { unique: true });

export const Quotation = mongoose.model<IQuotation>('Quotation', quotationSchema);
