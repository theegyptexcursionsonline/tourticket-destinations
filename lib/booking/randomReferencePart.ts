import { randomInt } from 'node:crypto';

const LETTERS_AND_DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * The random end of a booking reference, for example the `K3X9QA` in
 * `HE-12345678-K3X9QA`. A guest proves a booking is theirs with this
 * reference, so it must not be predictable from earlier references.
 */
export function randomReferencePart(length: number): string {
  return Array.from({ length }, () => LETTERS_AND_DIGITS[randomInt(LETTERS_AND_DIGITS.length)]).join('');
}
