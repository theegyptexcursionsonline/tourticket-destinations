/** @jest-environment node */
import { PDFDocument } from 'pdf-lib';
import { generateReceiptPdf } from '@/lib/utils/generateReceiptPdf';
import { createReceiptText } from '@/lib/utils/receiptText';

const receipt = (name: string, extra: object = {}) => generateReceiptPdf({
  orderId: 'MAK-20261230-1806F2FD',
  customer: { name, email: 'guest@example.test', phone: '+20 100' },
  orderedItems: [{ title: 'Giza day', quantity: 2, totalPrice: 20 }],
  pricing: { total: 21.6, symbol: '$' },
  booking: { date: '2026-12-30', time: '08:00' },
  ...extra,
});

describe('a receipt is made whatever the guest is called', () => {
  it.each([
    ['Polish', 'Łukasz Żółć'],
    ['Russian', 'Иван Петров'],
    ['Arabic', 'محمد عبد الله'],
    ['Greek', 'Γιώργος'],
    ['Western', 'José Müller'],
  ])('%s letters are all kept', async (_alphabet, name) => {
    expect((await PDFDocument.load(await receipt(name))).getPageCount()).toBe(1);
    const text = await createReceiptText(await PDFDocument.create(), [name]);
    expect(text.clean(name)).toBe(name);
  }, 60_000);

  it.each([['Chinese', '张伟'], ['emoji', 'Mona 🌴'], ['line break', 'Mona\nHassan'], ['nothing', '']])('%s does not cost the guest the ticket', async (_kind, name) => {
    expect((await PDFDocument.load(await receipt(name))).getPageCount()).toBe(1);
  }, 60_000);

  it('takes a trip title and a booking option in Arabic', async () => {
    const pdf = await receipt('Mona', {
      orderedItems: [{ title: 'رحلة الأهرامات', quantity: 1, totalPrice: 20, selectedBookingOption: { title: 'مجموعة خاصة' } }],
    });
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(1);
  }, 60_000);

  it('keeps every letter it can draw and drops only those no font has', async () => {
    const text = await createReceiptText(await PDFDocument.create(), ['Łukasz 张']);
    expect(text.clean('Łukasz 张')).toBe('Łukasz');
  }, 60_000);

  it('grows with the order instead of running into the footer', async () => {
    const items = Array.from({ length: 8 }, (_, k) => ({ title: `Tour ${k}`, quantity: 1, totalPrice: 10 }));
    const height = async (orderedItems: object[]) => (await PDFDocument.load(await receipt('Mona', { orderedItems }))).getPage(0).getHeight();
    expect(await height(items) - await height(items.slice(0, 1))).toBe(7 * 55);
  }, 60_000);
});
