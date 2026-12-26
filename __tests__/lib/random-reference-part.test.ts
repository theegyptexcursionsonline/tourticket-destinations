/** @jest-environment node */
jest.mock('node:crypto', () => ({ ...jest.requireActual('node:crypto'), randomInt: jest.fn(jest.requireActual('node:crypto').randomInt) }));

import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { randomReferencePart } from '@/lib/booking/randomReferencePart';

describe('the random end of a booking reference', () => {
  it('keeps the shape of the references guests already hold', () => {
    for (let i = 0; i < 500; i += 1) expect(randomReferencePart(6)).toMatch(/^[0-9A-Z]{6}$/);
    expect(randomReferencePart(10)).toMatch(/^[0-9A-Z]{10}$/);
  });

  it('comes from the secure source, one draw for each character', () => {
    const plain = jest.spyOn(Math, 'random');
    (randomInt as unknown as jest.Mock).mockClear();
    randomReferencePart(6);
    expect(randomInt).toHaveBeenCalledTimes(6);
    expect(randomInt).toHaveBeenCalledWith(36);
    expect(plain).not.toHaveBeenCalled();
    plain.mockRestore();
  });

  it('uses every letter and digit and does not repeat', () => {
    const made = Array.from({ length: 3000 }, () => randomReferencePart(6));
    expect(new Set(made.join('')).size).toBe(36);
    expect(new Set(made).size).toBeGreaterThan(2995);
  });

  it.each(['checkout', 'bookings/manual', 'webhooks/stripe'])('is used by %s, which keeps no plain random source', (route) => {
    const file = path.join(process.cwd(), 'app/api', route, 'route.ts');
    const code = fs.readFileSync(file, 'utf8');
    expect(code).toContain('const random = randomReferencePart(6);');
    expect(code).toContain('const reference = `${prefix}-${timestamp}-${random}`;');
    expect(code).not.toContain('Math.random');
  });
});
