import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IInventoryTransaction extends Document {
  organizationId: Types.ObjectId;
  rawMaterialId: Types.ObjectId;
  type: 'add' | 'remove' | 'reserve' | 'release' | 'consume' | 'adjust' | 'damage';
  quantity: number;
  previousAvailable: number;
  newAvailable: number;
  previousReserved: number;
  newReserved: number;
  referenceType: 'order' | 'batch' | 'purchase_order' | 'manual';
  referenceId?: string;
  notes?: string;
  performedBy: Types.ObjectId;
  createdAt: Date;
}

const inventoryTransactionSchema = new Schema<IInventoryTransaction>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    rawMaterialId: {
      type: Schema.Types.ObjectId,
      ref: 'RawMaterial',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['add', 'remove', 'reserve', 'release', 'consume', 'adjust', 'damage'],
      required: true,
    },
    quantity: { type: Number, required: true },
    previousAvailable: { type: Number, required: true },
    newAvailable: { type: Number, required: true },
    previousReserved: { type: Number, required: true },
    newReserved: { type: Number, required: true },
    referenceType: {
      type: String,
      enum: ['order', 'batch', 'purchase_order', 'manual'],
      default: 'manual',
    },
    referenceId: { type: String, default: '' },
    notes: { type: String, default: '' },
    performedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

inventoryTransactionSchema.index({ organizationId: 1, createdAt: -1 });

export const InventoryTransaction = mongoose.model<IInventoryTransaction>(
  'InventoryTransaction',
  inventoryTransactionSchema
);
