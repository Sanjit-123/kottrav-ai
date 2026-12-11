import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IShipment extends Document {
  organizationId: Types.ObjectId;
  shipmentNumber: string;
  orderId: Types.ObjectId;
  batchIds: Types.ObjectId[];
  quantity: number;
  deliveryLocation: string;
  transporterName: string;
  trackingNumber: string;
  vehicleNumber?: string;
  dispatchDate: Date;
  expectedDeliveryDate: Date;
  deliveredAt?: Date | null;
  status: 'scheduled' | 'dispatched' | 'in_transit' | 'delivered';
  proofOfDelivery?: string;
  deliveryNotes?: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const shipmentSchema = new Schema<IShipment>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    shipmentNumber: { type: String, required: true, trim: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    batchIds: [{ type: Schema.Types.ObjectId, ref: 'ProductionBatch' }],
    quantity: { type: Number, required: true, min: 1 },
    deliveryLocation: { type: String, required: true, trim: true },
    transporterName: { type: String, required: true, trim: true },
    trackingNumber: { type: String, required: true, trim: true },
    vehicleNumber: { type: String, default: '' },
    dispatchDate: { type: Date, required: true },
    expectedDeliveryDate: { type: Date, required: true },
    deliveredAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ['scheduled', 'dispatched', 'in_transit', 'delivered'],
      default: 'scheduled',
      index: true,
    },
    proofOfDelivery: { type: String, default: '' },
    deliveryNotes: { type: String, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

shipmentSchema.index({ organizationId: 1, shipmentNumber: 1 }, { unique: true });

export const Shipment = mongoose.model<IShipment>('Shipment', shipmentSchema);
