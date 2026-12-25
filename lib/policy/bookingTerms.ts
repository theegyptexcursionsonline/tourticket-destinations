/**
 * What a visitor is told about cancelling and about the charges added at checkout.
 *
 * The figures repeat what the code does: the refund steps are in
 * app/api/bookings/[id]/cancel/route.ts and the two charges are in the checkout pricing module.
 * __tests__/booking-terms-wording.test.ts fails if the words and the code part company.
 *
 * Trip and brand records still hold older sentences ("free cancellation up to 24 hours",
 * "no hidden fees"). They are not shown; the helpers below put the real rule in their place.
 */
export const REFUND_STEPS = { fullFromDays: 7, halfFromDays: 3, halfPercent: 50 } as const;
export const CHECKOUT_CHARGES = { serviceFeePercent: 3, taxPercent: 5 } as const;

type TermsText = {
  /** Short badge: always says until when cancelling is free. */
  badge: string;
  /** The whole refund rule. */
  rule: string;
  /** Next to any price shown before checkout. */
  feeNote: string;
  /** "Are there any hidden fees?" */
  feesAnswer: string;
  /** "Can I cancel or reschedule?" */
  changeAnswer: string;
};

const TERMS: Record<'en' | 'de' | 'es' | 'fr' | 'ru' | 'ar', TermsText> = {
  en: {
    badge: 'Free cancellation up to 7 days before',
    rule: 'Cancel 7 days or more before the tour date and you get a full refund. Cancel 3 to 6 days before and you get 50% back. There is no refund less than 3 days before.',
    feeNote: 'A 3% service fee and 5% taxes are added at checkout.',
    feesAnswer: 'The price on the product page is the price of the tour. At checkout we add a 3% service fee and 5% taxes. Both amounts and the full total are shown before you pay.',
    changeAnswer: 'Yes. Cancel 7 days or more before the tour date and you get a full refund. Cancel 3 to 6 days before and you get 50% back. There is no refund less than 3 days before. To change the date, contact us as early as you can; changes depend on availability.',
  },
  de: {
    badge: 'Kostenlos stornierbar bis 7 Tage vorher',
    rule: 'Bei Stornierung mindestens 7 Tage vor dem Tourdatum erhalten Sie den vollen Betrag zurück, 3 bis 6 Tage vorher 50 %. Bei weniger als 3 Tagen ist keine Erstattung möglich.',
    feeNote: 'An der Kasse kommen 3 % Servicegebühr und 5 % Steuern hinzu.',
    feesAnswer: 'Der Preis auf der Produktseite ist der Preis der Tour. An der Kasse kommen 3 % Servicegebühr und 5 % Steuern hinzu. Beide Beträge und den Gesamtpreis sehen Sie, bevor Sie bezahlen.',
    changeAnswer: 'Ja. Bei Stornierung mindestens 7 Tage vor dem Tourdatum erhalten Sie den vollen Betrag zurück, 3 bis 6 Tage vorher 50 %. Bei weniger als 3 Tagen ist keine Erstattung möglich. Für eine Umbuchung kontaktieren Sie uns bitte so früh wie möglich; sie hängt von der Verfügbarkeit ab.',
  },
  es: {
    badge: 'Cancelación gratuita hasta 7 días antes',
    rule: 'Si cancelas 7 días o más antes de la fecha del tour, te devolvemos el importe completo; entre 3 y 6 días antes, el 50 %. Con menos de 3 días de antelación no hay reembolso.',
    feeNote: 'Al pagar se añaden un 3 % de tarifa de servicio y un 5 % de impuestos.',
    feesAnswer: 'El precio de la página del producto es el precio del tour. Al pagar se añaden un 3 % de tarifa de servicio y un 5 % de impuestos. Verás ambos importes y el total antes de pagar.',
    changeAnswer: 'Sí. Si cancelas 7 días o más antes de la fecha del tour, te devolvemos el importe completo; entre 3 y 6 días antes, el 50 %. Con menos de 3 días de antelación no hay reembolso. Para cambiar la fecha, contáctanos lo antes posible; depende de la disponibilidad.',
  },
  fr: {
    badge: "Annulation gratuite jusqu'à 7 jours avant",
    rule: "Annulez 7 jours ou plus avant la date de l'excursion et vous êtes remboursé intégralement ; entre 3 et 6 jours avant, à 50 %. À moins de 3 jours, aucun remboursement n'est possible.",
    feeNote: 'Des frais de service de 3 % et des taxes de 5 % sont ajoutés au paiement.',
    feesAnswer: "Le prix affiché sur la page du produit est celui de l'excursion. Des frais de service de 3 % et des taxes de 5 % sont ajoutés au paiement. Les deux montants et le total sont affichés avant que vous ne payiez.",
    changeAnswer: "Oui. Annulez 7 jours ou plus avant la date de l'excursion et vous êtes remboursé intégralement ; entre 3 et 6 jours avant, à 50 %. À moins de 3 jours, aucun remboursement n'est possible. Pour changer de date, contactez-nous le plus tôt possible ; cela dépend des disponibilités.",
  },
  ru: {
    badge: 'Бесплатная отмена не позднее чем за 7 дней',
    rule: 'При отмене за 7 дней и более до даты тура возвращается вся сумма, за 3–6 дней — 50 %. Если до тура осталось менее 3 дней, деньги не возвращаются.',
    feeNote: 'При оформлении добавляются сервисный сбор 3 % и налоги 5 %.',
    feesAnswer: 'На странице продукта указана цена тура. При оформлении добавляются сервисный сбор 3 % и налоги 5 %. Обе суммы и общий итог видны до оплаты.',
    changeAnswer: 'Да. При отмене за 7 дней и более до даты тура возвращается вся сумма, за 3–6 дней — 50 %. Если до тура осталось менее 3 дней, деньги не возвращаются. Чтобы изменить дату, свяжитесь с нами как можно раньше: это зависит от наличия мест.',
  },
  ar: {
    badge: 'إلغاء مجاني حتى 7 أيام قبل الموعد',
    rule: 'عند الإلغاء قبل موعد الرحلة بـ 7 أيام أو أكثر تسترد كامل المبلغ، وقبله بـ 3 إلى 6 أيام تسترد 50%. لا يوجد استرداد إذا بقي أقل من 3 أيام.',
    feeNote: 'تضاف عند الدفع رسوم خدمة 3% وضرائب 5%.',
    feesAnswer: 'السعر في صفحة المنتج هو سعر الرحلة. تضاف عند الدفع رسوم خدمة 3% وضرائب 5%، ويظهر المبلغان والإجمالي الكامل قبل أن تدفع.',
    changeAnswer: 'نعم. عند الإلغاء قبل موعد الرحلة بـ 7 أيام أو أكثر تسترد كامل المبلغ، وقبله بـ 3 إلى 6 أيام تسترد 50%. لا يوجد استرداد إذا بقي أقل من 3 أيام. لتغيير الموعد تواصل معنا في أقرب وقت ممكن، ويعتمد ذلك على توفر الأماكن.',
  },
};

export type TermsLanguage = keyof typeof TERMS;
export const TERMS_LANGUAGES = Object.keys(TERMS) as TermsLanguage[];

export function bookingTerms(locale: string): TermsText {
  return TERMS[locale.split('-')[0] as TermsLanguage] ?? TERMS.en;
}

/** Stored questions carry no language mark, and untranslated ones appear on every language's page. */
function languageOf(text: string): TermsLanguage {
  if (/[\u0600-\u06ff]/.test(text)) return 'ar';
  if (/[\u0400-\u04ff]/.test(text)) return 'ru';
  if (/\b(ich|meine[nr]?|Sie|Tagen?|Stunden|kostenlose?|Gebühren|Stornierung)\b/i.test(text)) return 'de';
  if (/\b(puedo|mi|antes|horas|reserva|hay|cargos|gratuita)\b/i.test(text)) return 'es';
  if (/\b(puis-je|ma|mes|avant|heures|réservation|frais|gratuite)\b/i.test(text)) return 'fr';
  return 'en';
}

const CANCELLING = /cancel|refund|storn|erstatt|annul|reembols|rembours|отмен|возврат|إلغاء|استرد/i;
const HOURS = /\b\d+\s*-?\s*(h|hours?|hrs?|Stunden?|horas?|heures?)\b|\d+\s*(час|ساع)/i;
const GUEST_ASKS_TO_CANCEL = /^\s*(can i|how (do|can) i|kann ich|wie kann ich|¿?\s*(puedo|cómo puedo)|puis-je|comment (puis-je )?|могу ли|как (я могу )?|هل يمكنني|كيف يمكنني).*(cancel|storn|annul|отмен|إلغاء)/i;
const HIDDEN_FEES = /(hidden|versteckte[nr]?|ocult[oa]s?|cachés?|скрыт\S*|مخفية)\s+(fees?|costs?|charges?|Gebühren|Kosten)|(cargos|costes|costos|tarifas)\s+ocult|frais\s+cachés|скрыт\S*\s+(плат|сбор|расход)|رسوم\s+مخفية|final price|Endpreis/i;

/** True when stored text states its own cancellation deadline in hours, which is never the rule here. */
export function statesOldDeadline(text: unknown): boolean {
  return typeof text === 'string' && CANCELLING.test(text) && HOURS.test(text);
}

/** A stored question and answer, with the real rule where the record promises something else. */
export function correctedFaq<T extends { question: string; answer: string }>(item: T): T {
  const words = `${item.question} ${item.answer}`;
  if (HIDDEN_FEES.test(words)) return { ...item, answer: bookingTerms(languageOf(words)).feesAnswer };
  if (GUEST_ASKS_TO_CANCEL.test(item.question)) return { ...item, answer: bookingTerms(languageOf(words)).changeAnswer };
  return item;
}

/** A stored selling point, for example "Free cancellation up to 24 hours before". */
export function correctedSellingPoint(text: string): string {
  return statesOldDeadline(text) ? bookingTerms(languageOf(text)).badge : text;
}

// Lines that name something real besides tax keep that part.
const MIXED_LINES: Array<[RegExp, string]> = [
  [/^all taxes, fuel,? and road tolls\.?$/i, 'Fuel and road tolls'],
  [/^all taxes and fuel surcharges\.?$/i, 'Fuel surcharges'],
  [/^all tolls and taxes\.?$/i, 'Road tolls'],
  [/^alle mautgebühren und steuern\.?$/i, 'Mautgebühren'],
  [/^alle steuern und kraftstoffzuschläge\.?$/i, 'Kraftstoffzuschläge'],
  [/^alle steuern, kraftstoff- und straßengebühren\.?$/i, 'Kraftstoff und Straßengebühren'],
  [/^tou(s|tes) les taxes, carburant et péages\.?$/i, 'Carburant et péages'],
];

const CLAUSE = /[,;]?\s*(and|with|und|mit|ohne|sin|sans|y|et)?\s*(zero|no|ohne|keine|sin|sans)?\s*(hidden (fees?|costs?|charges?)|versteckten? (Gebühren|Kosten)|(cargos|costes|costos|tarifas) ocult[oa]s|frais cachés)/i;

const TAX_WORD = /tax|fee|charge|steuer|gebühr|bearbeitungskosten|impuesto|tarifa|cargo|frais|налог|сбор|плат[аы]|ضرائب|ضريبة|رسوم/i;
const ONLY_TAX_WORDS = new Set(
  ('all applicable any and or the ocal local service services tax taxes fee fees charge charges handling required included include includes inclusive with ' +
    'alle anwendbaren anwendbare lokalen lokale und sind enthalten inklusive inkl steuer steuern gebühr gebühren servicegebühr servicegebühren bearbeitungskosten dienstleistungen ' +
    'todos todas los las el la de del por y e servicio servicios impuesto impuestos tarifa tarifas cargo cargos tasas aplicables locales manejo incluido incluidos incluidas ' +
    'tous toutes tout les le des et taxe taxes frais charges service services locales applicables traitement inclus incluses compris comprises ' +
    'все всех и налог налоги сбор сборы сервисный сервисные включены включая местные применимые плата обслуживание за ' +
    'جميع كل و الضرائب ضرائب والضرائب ضريبة الرسوم رسوم والرسوم ورسوم الخدمة الخدمات والخدمات الخدمه المحلية المطبقة المطلوبة مشمولة شاملة').split(' '),
);

/**
 * Stored "what is included" and highlight lines. A line that only says taxes, fees or service charges are
 * covered, or that nothing is added later, contradicts checkout and is left out. Entry fees stay.
 */
export function withoutFeePromises(lines: string[] | undefined | null): string[] {
  return (lines ?? []).flatMap((line) => {
    if (typeof line !== 'string') return [];
    const mixed = MIXED_LINES.find(([pattern]) => pattern.test(line.trim()));
    if (mixed) return [mixed[1]];
    if (HIDDEN_FEES.test(line)) {
      const rest = line.replace(CLAUSE, '').replace(/\s+([.,])/g, '$1').trim();
      return HIDDEN_FEES.test(rest) || rest.length < 25 || /all.?inclusive|price includes all|beinhaltet alles/i.test(rest) ? [] : [rest];
    }
    const words = line.toLowerCase().replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean);
    return TAX_WORD.test(line) && words.every((word) => ONLY_TAX_WORDS.has(word)) ? [] : [line];
  });
}

type TripText = {
  cancellationPolicy?: string;
  includes?: string[];
  whatsIncluded?: string[];
  highlights?: string[];
  faq?: Array<{ question: string; answer: string }>;
  bookingOptions?: Array<{ highlights?: string[]; included?: string[] } & Record<string, unknown>>;
};

/** A trip record as the pages may show it: the stored record itself is never changed. */
export function withRealTerms<T extends object>(trip: T, locale: string): T {
  const source = trip as T & TripText;
  const next: TripText = { cancellationPolicy: bookingTerms(locale).rule };
  for (const field of ['includes', 'whatsIncluded', 'highlights'] as const) {
    if (Array.isArray(source[field])) next[field] = withoutFeePromises(source[field]);
  }
  if (Array.isArray(source.faq)) next.faq = source.faq.map((item) => (item?.question && item?.answer ? correctedFaq(item) : item));
  if (Array.isArray(source.bookingOptions)) {
    next.bookingOptions = source.bookingOptions.map((option) => ({
      ...option,
      ...(Array.isArray(option?.highlights) ? { highlights: withoutFeePromises(option.highlights) } : {}),
      ...(Array.isArray(option?.included) ? { included: withoutFeePromises(option.included) } : {}),
    }));
  }
  return { ...trip, ...next };
}
