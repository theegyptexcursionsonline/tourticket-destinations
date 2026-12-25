/** @jest-environment node */
// Every record keeps who created, changed and archived it: a staff member's name and mail address.
// Public pages and lists hand whole records to the browser, so those details were in the page source
// of the trip, destination and category lists, and in three public lists, for anyone to read.
import mongoose from 'mongoose';
import AttractionPage from '@/lib/models/AttractionPage';
import Category from '@/lib/models/Category';
import Destination from '@/lib/models/Destination';
import Tour from '@/lib/models/Tour';

const STAFF = ['createdBy', 'updatedBy', 'archivedBy'];
const models: Array<[string, mongoose.Model<any>]> = [['Tour', Tour as never], ['Destination', Destination as never], ['Category', Category as never], ['AttractionPage', AttractionPage as never]];

/** The projection the library really sends to the database for this read. */
const sent = (query: mongoose.Query<any, any>) => {
  (query as unknown as { _applyPaths(): void })._applyPaths();
  return (query as unknown as { _fields?: Record<string, number> })._fields ?? {};
};
const left = (fields: Record<string, number>, name: string) => fields[name] === 0 || ['id', 'name', 'email'].every((part) => fields[`${name}.${part}`] === 0);

describe.each(models)('%s', (_, model) => {
  it('leaves staff details out of every read that does not ask for them', () => {
    for (const read of [model.find({}), model.findOne({}).lean(), model.findById('507f1f77bcf86cd799439011'), model.findOneAndUpdate({}, { $set: { slug: 'x' } })]) {
      const fields = sent(read as never);
      expect(STAFF.filter((name) => !left(fields, name))).toEqual([]);
    }
  });

  it('still gives them to a staff screen that asks', () => {
    const asked = sent(model.find({}).select('+createdBy +updatedBy +archivedBy') as never);
    expect(STAFF.filter((name) => left(asked, name))).toEqual([]);
    const listed = sent(model.find({}).select('slug createdBy updatedBy') as never);
    expect(listed).toMatchObject({ slug: 1, createdBy: 1, updatedBy: 1 });
  });
});

it('the staff destination list asks for them', () => {
  const code = jest.requireActual('node:fs').readFileSync(`${process.cwd()}/app/api/admin/destinations/route.ts`, 'utf8') as string;
  expect(code).toContain("Destination.find(filter).select('+createdBy +updatedBy')");
});
