import mongoose, { Document, Schema } from 'mongoose';

export interface IOrganization extends Document {
  name: string;
  organizationType: string;
  manufacturingCategory: string;
  location: string;
  contactEmail: string;
  contactPhone: string;
  artisanCountEstimate: number;
  productsManufactured: string[];
  status: 'pending' | 'approved' | 'suspended';
  subscriptionTier: 'starter' | 'growth' | 'enterprise';
  clusters: string[];
  settings: {
    currency: string;
    defaultLanguage: 'en' | 'ta';
    qualityThresholdPercent: number;
    allowShortageOverride: boolean;
  };
  createdAt: Date;
  updatedAt: Date;
}

const organizationSchema = new Schema<IOrganization>(
  {
    name: { type: String, required: true, trim: true },
    organizationType: { type: String, required: true, trim: true },
    manufacturingCategory: { type: String, required: true, trim: true },
    location: { type: String, required: true, trim: true },
    contactEmail: { type: String, required: true, lowercase: true, trim: true },
    contactPhone: { type: String, required: true, trim: true },
    artisanCountEstimate: { type: Number, default: 10, min: 1 },
    productsManufactured: [{ type: String, trim: true }],
    status: {
      type: String,
      enum: ['pending', 'approved', 'suspended'],
      default: 'approved',
      index: true,
    },
    subscriptionTier: {
      type: String,
      enum: ['starter', 'growth', 'enterprise'],
      default: 'growth',
    },
    clusters: [{ type: String, trim: true }],
    settings: {
      currency: { type: String, default: 'INR' },
      defaultLanguage: { type: String, enum: ['en', 'ta'], default: 'en' },
      qualityThresholdPercent: { type: Number, default: 95 },
      allowShortageOverride: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

export const Organization = mongoose.model<IOrganization>('Organization', organizationSchema);
