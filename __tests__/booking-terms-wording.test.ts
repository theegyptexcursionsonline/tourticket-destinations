import fs from 'node:fs';
import path from 'node:path';
import {
  bookingTerms,
  CHECKOUT_CHARGES,
  correctedFaq,
  correctedSellingPoint,
  REFUND_STEPS,
  TERMS_LANGUAGES,
  withoutFeePromises,
  withRealTerms,
} from '@/lib/policy/bookingTerms';

const root = process.cwd();
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const files = (dir: string): string[] =>
  fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const next = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return /__tests__|^app\/admin|^app\/api\/admin|\/terms$|\/privacy$/.test(next) ? [] : files(next);
    return /\.(tsx?|html|json)$/.test(entry.name) ? [next] : [];
  });

describe('cancellation and checkout charges are described as the code applies them', () => {
  it('uses the refund steps of every route that cancels a booking', () => {
    for (const route of ['app/api/bookings/[id]/cancel/route.ts', 'app/api/admin/bookings/[id]/cancel/route.ts', 'app/api/admin/bookings/[id]/route.ts']) {
      const code = read(route);
      expect(code).toContain(`if (daysUntilTour >= ${REFUND_STEPS.fullFromDays}) refundPercentage = 100;`);
      expect(code).toContain(`else if (daysUntilTour >= ${REFUND_STEPS.halfFromDays}) refundPercentage = ${REFUND_STEPS.halfPercent};`);
      expect(code).toContain('else refundPercentage = 0;');
    }
  });

  it('uses the charges of the pricing code', () => {
    const file = ['lib/security/checkoutPricing.ts', 'lib/checkoutPricing.ts'].find((name) => fs.existsSync(path.join(root, name)))!;
    expect(read(file)).toMatch(new RegExp(`serviceFee = .*subtotal \\* 0\\.0${CHECKOUT_CHARGES.serviceFeePercent}\\b`));
    expect(read(file)).toMatch(new RegExp(`tax = .*subtotal \\* 0\\.0${CHECKOUT_CHARGES.taxPercent}\\b`));
  });

  it.each(TERMS_LANGUAGES)('%s states every figure', (language) => {
    const terms = bookingTerms(language);
    expect(terms.badge).toMatch(/\b7\b/);
    for (const text of [terms.rule, terms.changeAnswer]) {
      expect(text.match(/\d+/g)).toEqual(expect.arrayContaining(['7', '3', '6', '50']));
    }
    for (const text of [terms.feeNote, terms.feesAnswer]) expect(text.match(/\d+/g)).toEqual(['3', '5']);
    const messages = JSON.parse(read(`messages/${language}.json`));
    expect(messages.tour.freeCancellationShort).toBe(terms.badge);
    expect(messages.tourCard.freeCancellation).toBe(terms.badge);
    expect(messages.tour.upTo24Hours).toBe(terms.rule);
    expect(messages.about.freeCancellationDescription).toBe(terms.rule);
    expect(messages.destinations.faqCancellationAnswer).toBe(terms.rule);
    expect(messages.contact.faqModifyBookingAnswer).toContain(terms.rule);
    expect(messages.checkout.serviceFee).toContain('3');
    expect(messages.booking.taxes).toContain('5');
  });

  it('leaves no other deadline or price promise in the pages, messages or mails', () => {
    const promise = /(free cancell?ation|cancel(led)? (for free|up to)|kostenlos\w* stornier\w*|cancelación gratuita|annulation gratuite|бесплатн\S+ отмен\S+|إلغاء مجاني)[^.'"`]{0,60}\b(8|12|24|48|72)\b|the final price\b|ist der Endpreis|no hidden (fees|charges)|السعر الظاهر هو النهائي/i;
    const found = [...files('app'), ...files('components'), ...files('lib'), ...files('messages')]
      .filter((file) => file !== 'lib/policy/bookingTerms.ts')
      .filter((file) => promise.test(read(file)));
    expect(found).toEqual([]);
  });

  it('says so where the guest is about to pay', () => {
    expect(read('components/BookingSidebar.tsx')).toContain('bookingTerms(locale).feeNote');
    expect(read('components/CartSidebar.tsx')).toContain('bookingTerms(locale).feeNote');
    expect(read('app/[locale]/[slug]/TourDetailClientPage.tsx')).toContain('bookingTerms(locale).feeNote');
    expect(read('app/[locale]/checkout/CheckoutClientPage.tsx').match(/bookingTerms\(locale\)\.rule/g)).toHaveLength(2);
    expect(read('lib/email/templates/booking-confirmation.html')).toContain('{{refundRule}}');
    expect(read('lib/email/emailService.ts')).toContain("refundRule: bookingTerms('en').rule");
    expect(read('components/schema/TourSchema.tsx')).toContain('valueAddedTaxIncluded: false');
  });
});

describe('stored wording that promises something else', () => {
  it('replaces the policy, questions and lines without changing the record', () => {
    const stored = {
      title: 'Giza',
      cancellationPolicy: 'Free cancellation up to 24 hours before for full refund.',
      includes: ['Hotel pickup', 'All taxes and service charges'],
      whatsIncluded: ['Entry fees', 'All fees', 'Taxes included', 'All taxes, fuel, and road tolls'],
      highlights: ['Private guide', 'All-inclusive pricing with no hidden fees'],
      faq: [{ question: 'Can I cancel or modify my tickets?', answer: 'You can cancel up to 24 hours before.' }],
      bookingOptions: [{ id: 'a', price: 40, highlights: ['All fees included', 'Lunch'] }],
    };
    const copy = JSON.parse(JSON.stringify(stored));
    const shown = withRealTerms(stored, 'en');
    expect(shown.cancellationPolicy).toBe(bookingTerms('en').rule);
    expect(shown.includes).toEqual(['Hotel pickup']);
    expect(shown.whatsIncluded).toEqual(['Entry fees', 'Fuel and road tolls']);
    expect(shown.highlights).toEqual(['Private guide']);
    expect(shown.faq[0].answer).toBe(bookingTerms('en').changeAnswer);
    expect(shown.bookingOptions[0]).toEqual({ id: 'a', price: 40, highlights: ['Lunch'] });
    expect(stored).toEqual(copy);
  });

  it('works on a trip with no lists at all', () => {
    expect(withRealTerms({ title: 'Nile' }, 'de')).toEqual({ title: 'Nile', cancellationPolicy: bookingTerms('de').rule });
    expect(withoutFeePromises(undefined)).toEqual([]);
  });

  it.each([
    'All taxes & service charge.', 'All ocal taxes, fees and handling charges', 'All applicable service charges and taxes included.',
    'Alle Steuern und Servicegebühren', 'Steuern inklusive', 'Alle lokalen Steuern, Gebühren und Bearbeitungskosten',
    'Todos los cargos por servicio y impuestos aplicables incluidos.', 'Todos los impuestos locales, tarifas y cargos de manejo',
    'Toutes les taxes et frais de service.', 'Tous les taxes locales, frais et charges de traitement',
    'جميع الضرائب ورسوم الخدمة مشمولة.', 'جميع الرسوم المطلوبة', 'الضرائب والرسوم.', 'Keine versteckten Gebühren - der Preis beinhaltet alles',
  ])('leaves out "%s"', (line) => expect(withoutFeePromises([line])).toEqual([]));

  it.each([
    'Entry fees to all sites', 'Skip the taxi queue', 'Hidden gems of old Cairo', 'Alle Eintrittsgebühren', 'جميع رسوم الدخول', 'National park fees',
    'Equipment & Fees: Snorkeling equipment, Island entry fees & Marine tax', 'Todas las entradas', 'Toutes les entrées', 'وجبات خفيفة', 'Lunch and soft drinks',
  ])('keeps "%s"', (line) => expect(withoutFeePromises([line])).toEqual([line]));

  it('keeps the true part of a longer line', () => {
    expect(withoutFeePromises(['Enjoy a fully personalized experience tailored to your pace with no hidden fees.'])).toEqual(['Enjoy a fully personalized experience tailored to your pace.']);
  });

  it('answers in the language the question is written in', () => {
    expect(correctedFaq({ question: 'Kann ich meine Buchung stornieren?', answer: 'Ja, bis 24 Stunden vorher.' }).answer).toBe(bookingTerms('de').changeAnswer);
    expect(correctedFaq({ question: 'Are there any hidden fees?', answer: 'No.' }).answer).toBe(bookingTerms('en').feesAnswer);
    expect(correctedSellingPoint('Free cancellation up to 24 hours before')).toBe(bookingTerms('en').badge);
  });

  it('leaves what happens when the operator cancels, and unrelated questions, alone', () => {
    for (const item of [
      { question: 'What happens if my tour is canceled by the operator?', answer: 'We provide a full refund.' },
      { question: 'Will we definitely see dolphins?', answer: 'If not, we offer a 50% refund or free rebooking.' },
      { question: 'When do I hear from you?', answer: 'Within 24 hours.' },
    ]) expect(correctedFaq(item)).toEqual(item);
    expect(correctedSellingPoint('Licensed & insured with experienced captains')).toBe('Licensed & insured with experienced captains');
  });
});
