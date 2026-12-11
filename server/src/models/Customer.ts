import mongoose, { Document, Schema, Types } from 'mongoose';

export type CustomerType =
  | 'individual'
  | 'retail'
  | 'wholesaler'
  | 'corporate'
  | 'ecommerce'
  | 'government'
  | 'exporter';

export interface ICustomer extends Document {
  organizationId: Types.ObjectId;
  name: string;
  type: CustomerType;
  contactPerson: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  gstNumber?: string;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const customerSchema = new Schema<ICustomer>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ['individual', 'retail', 'wholesaler', 'corporate', 'ecommerce', 'government', 'exporter'],
      default: 'individual',
    },
    contactPerson: { type: String, default: '', trim: true },
    email: { type: String, default: '', lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    city: { type: String, default: '', trim: true },
    state: { type: String, default: '', trim: true },
    gstNumber: { type: String, default: '', trim: true },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

customerSchema.index({ organizationId: 1, name: 1 });

export const Customer = mongoose.model<ICustomer>('Customer', customerSchema);
