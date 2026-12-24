/**
 * Whether a value from an address is a record id at all. The database driver's
 * own check also accepts any 12-character text, and a value it refuses throws
 * inside the query, which a customer sees as a server failure (500) instead of
 * a bad request (400).
 */
export function isRecordId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{24}$/i.test(value);
}
