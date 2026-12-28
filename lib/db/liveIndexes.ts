// Creates the database indexes the models declare, away from visitors.
//
// Mongoose would do this on every server start, on the connections the first visitor is waiting
// for (a hundred questions to a database far away). In production that is off
// (lib/dbConnect.ts) and the five-minute housekeeping job calls this instead, once per release.
// Asking for an index that exists changes nothing.
import mongoose from 'mongoose';
import AbuseRateLimit from '@/lib/models/AbuseRateLimit';
import AdminLoginAudit from '@/lib/models/AdminLoginAudit';
import AdminMutationAudit from '@/lib/models/AdminMutationAudit';
import AttractionPage from '@/lib/models/AttractionPage';
import Availability from '@/lib/models/Availability';
import Blog from '@/lib/models/Blog';
import Booking from '@/lib/models/Booking';
import Category from '@/lib/models/Category';
import CheckoutAttemptLease from '@/lib/models/CheckoutAttemptLease';
import CheckoutPaymentQuote from '@/lib/models/CheckoutPaymentQuote';
import Comment from '@/lib/models/Comment';
import ContentPublishReceipt from '@/lib/models/ContentPublishReceipt';
import Destination from '@/lib/models/Destination';
import Discount from '@/lib/models/Discount';
import HeroSettings from '@/lib/models/HeroSettings';
import InternalLinkBlock from '@/lib/models/InternalLinkBlock';
import Otp from '@/lib/models/Otp';
import PaidOrderCase from '@/lib/models/PaidOrderCase';
import PlannerOffer from '@/lib/models/PlannerOffer';
import RefundTask from '@/lib/models/RefundTask';
import RevenueMachineNonce from '@/lib/models/RevenueMachineNonce';
import RevenuePriceExecution from '@/lib/models/RevenuePriceExecution';
import RevenuePriceOverride from '@/lib/models/RevenuePriceOverride';
import Review from '@/lib/models/Review';
import SpecialOffer from '@/lib/models/SpecialOffer';
import StopSale from '@/lib/models/StopSale';
import StopSaleLog from '@/lib/models/StopSaleLog';
import Tenant from '@/lib/models/Tenant';
import Tour from '@/lib/models/Tour';
import TripMailOptOut from '@/lib/models/TripMailOptOut';
import User from '@/lib/models/user';

interface IndexedModel {
  modelName: string;
  schema: { get(option: 'autoIndex'): unknown };
  createIndexes(): Promise<unknown>;
}

/** Every model that declares an index. A test compares this list with lib/models. */
export const INDEXED_MODELS = [
  AbuseRateLimit,
  AdminLoginAudit,
  AdminMutationAudit,
  AttractionPage,
  Availability,
  Blog,
  Booking,
  Category,
  CheckoutAttemptLease,
  CheckoutPaymentQuote,
  Comment,
  ContentPublishReceipt,
  Destination,
  Discount,
  HeroSettings,
  InternalLinkBlock,
  Otp,
  PaidOrderCase,
  PlannerOffer,
  RefundTask,
  RevenueMachineNonce,
  RevenuePriceExecution,
  RevenuePriceOverride,
  Review,
  SpecialOffer,
  StopSale,
  StopSaleLog,
  Tenant,
  Tour,
  TripMailOptOut,
  User,
] as unknown as IndexedModel[];

/** The main site and the other tour sites keep their own note in the same database. */
const MARK = 'live-indexes:tour-sites';
let running: Promise<string[]> | null = null;

async function ensure(): Promise<string[]> {
  const refused: string[] = [];
  await Promise.all(INDEXED_MODELS.map(async (model) => {
    // These say themselves that only a reviewed migration may touch their indexes.
    if (model.schema.get('autoIndex') === false) return;
    try {
      await model.createIndexes();
    } catch (error) {
      refused.push(`${model.modelName}: ${error instanceof Error && 'codeName' in error ? String(error.codeName) : 'error'}`);
    }
  }));
  if (refused.length) console.warn('[live-indexes] Not created as declared:', refused.sort().join('; '));
  return refused;
}

/**
 * Once per release: the job runs on whichever server is free, and asking takes that server
 * several seconds. A note in the database says which release has asked already. Without a
 * release name (a local copy) it is once per server.
 *
 * Never throws: an index that cannot be created is reported, and the job's own work stands.
 */
export function ensureLiveIndexesOnce(release = process.env.COMMIT_REF): Promise<string[]> {
  running ??= (async () => {
    const notes = mongoose.connection.db?.collection<{ _id: string; release?: string }>('maintenance_notes');
    if (!release || !notes) return ensure();
    try {
      if ((await notes.findOne({ _id: MARK }))?.release === release) return [];
      const refused = await ensure();
      await notes.updateOne({ _id: MARK }, { $set: { release, refused, at: new Date() } }, { upsert: true });
      return refused;
    } catch (error) {
      console.warn('[live-indexes] Not finished:', error instanceof Error ? error.name : 'error');
      running = null;
      return [];
    }
  })();
  return running;
}
