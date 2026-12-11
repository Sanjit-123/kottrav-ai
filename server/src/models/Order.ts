import mongoose, { Document, Schema, Types } from 'mongoose';

export type OrderStatus =
  | 'draft'
  | 'confirmed'
  | 'awaiting_materials'
  | 'in_production'
  | 'quality_check'
  | 'ready_for_dispatch'
  | 'partially_delivered'
  | 'completed'
  | 'cancelled';

export interface IMaterialRequirementSnapshot {
  rawMaterialId: Types.ObjectId;
  materialName: string;
  unit: string;
  requiredQuantity: number;
  reservedQuantity: number;
  shortageQuantity: number;
}

export interface IOrder extends Document {
  organizationId: Types.ObjectId;
  orderNumber: string;
  orderType: 'individual' | 'bulk';
  customerId: Types.ObjectId;
  customerCategory: string;
  productId: Types.ObjectId;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  specifications?: string;
  deliveryDeadline: Date;
  deliveryLocation: string;
  qualityRequirements?: string;
  packagingRequirements?: string;
  paymentTerms?: string;
  advancePaymentRequired: number;
  specialInstructions?: string;
  contractAttachments: string[];
  quotationId?: Types.ObjectId | null;
  status: OrderStatus;
  materialReservationStatus: 'pending' | 'reserved' | 'shortage' | 'shortage_approved';
  materialRequirements: IMaterialRequirementSnapshot[];
  shortageApprovalNote?: string;
  producedQuantity: number;
  approvedQuantity: number;
  rejectedQuantity: number;
  dispatchedQuantity: number;
  paidAmount: number;
  paymentStatus: 'unpaid' | 'advance_paid' | 'partially_paid' | 'paid';
  source?: 'erp' | 'kottravai_storefront';
  externalOrderRef?: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const orderSchema = new Schema<IOrder>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    orderNumber: { type: String, required: true, trim: true },
    orderType: {
      type: String,
      enum: ['individual', 'bulk'],
      required: true,
      index: true,
    },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
    customerCategory: { type: String, default: 'individual' },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    specifications: { type: String, default: '' },
    deliveryDeadline: { type: Date, required: true },
    deliveryLocation: { type: String, required: true, trim: true },
    qualityRequirements: { type: String, default: '' },
    packagingRequirements: { type: String, default: '' },
    paymentTerms: { type: String, default: 'Net 15' },
    advancePaymentRequired: { type: Number, default: 0, min: 0 },
    specialInstructions: { type: String, default: '' },
    contractAttachments: [{ type: String }],
    quotationId: { type: Schema.Types.ObjectId, ref: 'Quotation', default: null },
    status: {
      type: String,
      enum: [
        'draft',
        'confirmed',
        'awaiting_materials',
        'in_production',
        'quality_check',
        'ready_for_dispatch',
        'partially_delivered',
        'completed',
        'cancelled',
      ],
      default: 'draft',
      index: true,
    },
    materialReservationStatus: {
      type: String,
      enum: ['pending', 'reserved', 'shortage', 'shortage_approved'],
      default: 'pending',
    },
    materialRequirements: [
      {
        rawMaterialId: { type: Schema.Types.ObjectId, ref: 'RawMaterial' },
        materialName: { type: String },
        unit: { type: String },
        requiredQuantity: { type: Number },
        reservedQuantity: { type: Number },
        shortageQuantity: { type: Number },
      },
    ],
    shortageApprovalNote: { type: String, default: '' },
    producedQuantity: { type: Number, default: 0, min: 0 },
    approvedQuantity: { type: Number, default: 0, min: 0 },
    rejectedQuantity: { type: Number, default: 0, min: 0 },
    dispatchedQuantity: { type: Number, default: 0, min: 0 },
    paidAmount: { type: Number, default: 0, min: 0 },
    paymentStatus: {
      type: String,
      enum: ['unpaid', 'advance_paid', 'partially_paid', 'paid'],
      default: 'unpaid',
    },
    source: {
      type: String,
      enum: ['erp', 'kottravai_storefront'],
      default: 'erp',
      index: true,
    },
    externalOrderRef: { type: String, default: '', index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

orderSchema.index({ organizationId: 1, orderNumber: 1 }, { unique: true });

export const Order = mongoose.model<IOrder>('Order', orderSchema);
