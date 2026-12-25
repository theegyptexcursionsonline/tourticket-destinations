import mongoose, { type Document, type Model, Schema } from 'mongoose';

/**
 * Money that a person has to send back by hand after a paid booking was cancelled. One per booking, written
 * in the same transaction as the cancellation, so neither can exist without the other.
 * Nothing in this site sends the money.
 */
export type RefundTaskStatus = 'open' | 'done' | 'withdrawn';

export interface IRefundTask extends Document {
  tenantId: string;
  bookingId: mongoose.Types.ObjectId;
  bookingReference?: string;
  paymentId?: string;
  currency: string;
  paidMinor: number;
  dueMinor: number;
  percentage: number;
  cancelledBy: 'guest' | 'staff';
  cancelledAt: Date;
  customerName?: string;
  customerEmail?: string;
  tourTitle?: string;
  tourDate?: string;
  status: RefundTaskStatus;
  doneAt?: Date;
  doneBy?: string;
  note?: string;
  createdAt: Date;
}

const RefundTaskSchema = new Schema<IRefundTask>({
  tenantId: { type: String, required: true },
  bookingId: { type: Schema.Types.ObjectId, required: true },
  bookingReference: { type: String, maxlength: 100 },
  paymentId: { type: String, maxlength: 255 },
  currency: { type: String, required: true, uppercase: true, minlength: 3, maxlength: 3 },
  paidMinor: { type: Number, required: true, min: 1 },
  dueMinor: { type: Number, required: true, min: 0 },
  percentage: { type: Number, required: true, min: 0, max: 100 },
  cancelledBy: { type: String, enum: ['guest', 'staff'], required: true },
  cancelledAt: { type: Date, required: true },
  customerName: { type: String, maxlength: 201 },
  customerEmail: { type: String, maxlength: 254 },
  tourTitle: { type: String, maxlength: 300 },
  tourDate: { type: String, maxlength: 10 },
  status: { type: String, enum: ['open', 'done', 'withdrawn'], default: 'open' },
  doneAt: Date,
  doneBy: { type: String, maxlength: 254 },
  note: { type: String, maxlength: 500 },
}, { timestamps: true });

RefundTaskSchema.index({ bookingId: 1 }, { unique: true, name: 'booking_unique' });
RefundTaskSchema.index({ status: 1, tenantId: 1, _id: -1 });
RefundTaskSchema.index({ paymentId: 1, status: 1 });

const RefundTask: Model<IRefundTask> =
  (mongoose.models.NetworkRefundTask as Model<IRefundTask> | undefined)
  || mongoose.model<IRefundTask>('NetworkRefundTask', RefundTaskSchema, 'networkrefundtasks');

export default RefundTask;
