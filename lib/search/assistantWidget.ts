/**
 * Which hosted trip assistant a site may show. The assistant answers from ONE brand's trips.
 * Every site used to load the main EEO brand's, so a guest in Dahab was offered another
 * company's trips and each one said "Details unavailable". A site now has an assistant only
 * when its own is named here:
 * NEXT_PUBLIC_FOXES_SEARCH_WIDGETS='{"dahab-excursions":"wgt_…"}'
 */
const MAIN_BRAND_WIDGET = 'wgt_6JW5umlfasNQfJywtFPs6g';

export function assistantWidgetFor(
  tenantId: string | null | undefined,
  setting: string | undefined = process.env.NEXT_PUBLIC_FOXES_SEARCH_WIDGETS,
): string | null {
  if (!tenantId) return null;
  if (tenantId === 'default') return MAIN_BRAND_WIDGET;
  try {
    const widget = setting ? (JSON.parse(setting) as Record<string, unknown>)?.[tenantId] : undefined;
    return typeof widget === 'string' && /^wgt_[\w-]+$/.test(widget) ? widget : null;
  } catch {
    return null;
  }
}
