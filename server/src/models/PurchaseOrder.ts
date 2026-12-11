import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IPurchaseOrderItem {
  rawMaterialId: Types.ObjectId;
  materialName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface IPurchaseOrder extends Document {
  organizationId: Types.ObjectId;
  poNumber: string;
  supplierId?: Types.ObjectId | null;
  status:
    | 'requested'
    | 'quotation_received'
    | 'approved'
    | 'ordered'
    | 'in_transit'
    | 'delivered'
    | 'cancelled';
  items: IPurchaseOrderItem[];
  totalAmount: number;
  supplierQuotationRef?: string;
  expectedDeliveryDate?: Date;
  deliveredAt?: Date;
  notes?: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const purchaseOrderSchema = new Schema<IPurchaseOrder>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    poNumber: { type: String, required: true, trim: true },
    supplierId: { type: Schema.Types.ObjectId, ref: 'Supplier', default: null },
    status: {
      type: String,
      enum: [
        'requested',
        'quotation_received',
        'approved',
        'ordered',
        'in_transit',
        'delivered',
        'cancelled',
      ],
      default: 'requested',
    },
    items: [
      {
        rawMaterialId: { type: Schema.Types.ObjectId, ref: 'RawMaterial', required: true },
        materialName: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1 },
        unitPrice: { type: Number, required: true, min: 0 },
        totalPrice: { type: Number, required: true, min: 0 },
      },
    ],
    totalAmount: { type: Number, required: true, min: 0 },
    supplierQuotationRef: { type: String, default: '' },
    expectedDeliveryDate: { type: Date },
    deliveredAt: { type: Date },
    notes: { type: String, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

purchaseOrderSchema.index({ organizationId: 1, poNumber: 1 }, { unique: true });

export const PurchaseOrder = mongoose.model<IPurchaseOrder>('PurchaseOrder', purchaseOrderSchema);
