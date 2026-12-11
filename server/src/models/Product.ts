import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IBomItem {
  rawMaterialId: Types.ObjectId;
  materialName: string;
  quantityPerUnit: number;
  unit: string;
}

export interface IProduct extends Document {
  organizationId: Types.ObjectId;
  sku: string;
  name: string;
  category: string;
  description?: string;
  unitPrice: number;
  requiredSkills: string[];
  estimatedHoursPerUnit: number;
  billOfMaterials: IBomItem[];
  packagingCostPerUnit: number;
  laborCostPerUnit: number;
  imageUrl?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const productSchema = new Schema<IProduct>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    sku: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    unitPrice: { type: Number, required: true, min: 0 },
    requiredSkills: [{ type: String, trim: true }],
    estimatedHoursPerUnit: { type: Number, default: 0.5, min: 0.01 },
    billOfMaterials: [
      {
        rawMaterialId: { type: Schema.Types.ObjectId, ref: 'RawMaterial', required: true },
        materialName: { type: String, required: true },
        quantityPerUnit: { type: Number, required: true, min: 0.0001 },
        unit: { type: String, required: true },
      },
    ],
    packagingCostPerUnit: { type: Number, default: 15, min: 0 },
    laborCostPerUnit: { type: Number, default: 40, min: 0 },
    imageUrl: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

productSchema.index({ organizationId: 1, sku: 1 }, { unique: true });

export const Product = mongoose.model<IProduct>('Product', productSchema);
