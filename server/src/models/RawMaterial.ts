import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IRawMaterial extends Document {
  organizationId: Types.ObjectId;
  materialCode: string;
  name: string;
  category: string;
  unit: string;
  availableQuantity: number;
  reservedQuantity: number;
  minimumStockLevel: number;
  unitPurchasePrice: number;
  supplierId?: Types.ObjectId | null;
  damagedQuantity: number;
  lastRestockedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const rawMaterialSchema = new Schema<IRawMaterial>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    materialCode: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    unit: { type: String, required: true, trim: true },
    availableQuantity: { type: Number, required: true, min: 0, default: 0 },
    reservedQuantity: { type: Number, required: true, min: 0, default: 0 },
    minimumStockLevel: { type: Number, required: true, min: 0, default: 100 },
    unitPurchasePrice: { type: Number, required: true, min: 0 },
    supplierId: { type: Schema.Types.ObjectId, ref: 'Supplier', default: null },
    damagedQuantity: { type: Number, default: 0, min: 0 },
    lastRestockedAt: { type: Date },
  },
  { timestamps: true }
);

rawMaterialSchema.index({ organizationId: 1, materialCode: 1 }, { unique: true });

export const RawMaterial = mongoose.model<IRawMaterial>('RawMaterial', rawMaterialSchema);
