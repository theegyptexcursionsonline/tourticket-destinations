import mongoose, { type Document, type Model, Schema } from 'mongoose';

/**
 * A payment that was taken and could not become a booking, because the last seat went to someone else.
 * One record per payment, so a repeated confirmation or provider message adds nothing.
 *
 * Nothing here moves money. The provider's messages for every brand go to the main site, which returns a
 * payment it cannot fulfil; this record is how staff see the case and its state, whatever happened there.
 */
export type PaidOrderCaseStatus = 'open' | 'returned' | 'booked';

export interface IPaidOrderCase extends Document {
  tenantId: string;
  paymentId: string;
  amountMinor: number;
  currency: string;
  status: PaidOrderCaseStatus;
  reason: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  items: Array<{ title?: string; date?: string; time?: string; guests?: number }>;
  timesSeen: number;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const PaidOrderCaseSchema = new Schema<IPaidOrderCase>({
  tenantId: { type: String, required: true },
  paymentId: { type: String, required: true, maxlength: 255 },
  amountMinor: { type: Number, required: true, min: 0 },
  currency: { type: String, required: true, uppercase: true, minlength: 3, maxlength: 3 },
  status: { type: String, enum: ['open', 'returned', 'booked'], default: 'open' },
  reason: { type: String, required: true, maxlength: 200 },
  customerName: { type: String, maxlength: 201 },
  customerEmail: { type: String, maxlength: 254 },
  customerPhone: { type: String, maxlength: 50 },
  items: [{ _id: false, title: String, date: String, time: String, guests: Number }],
  timesSeen: { type: Number, default: 0 },
  resolvedAt: Date,
}, { timestamps: true });

PaidOrderCaseSchema.index({ tenantId: 1, paymentId: 1 }, { unique: true, name: 'tenant_payment_unique' });
PaidOrderCaseSchema.index({ status: 1, tenantId: 1, _id: -1 });

const PaidOrderCase: Model<IPaidOrderCase> =
  (mongoose.models.NetworkPaidOrderCase as Model<IPaidOrderCase> | undefined)
  || mongoose.model<IPaidOrderCase>('NetworkPaidOrderCase', PaidOrderCaseSchema, 'networkpaidordercases');

export default PaidOrderCase;
