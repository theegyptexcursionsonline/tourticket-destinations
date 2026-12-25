/**
 * The brands a trip may be shown on after a staff edit.
 *
 * A trip listed under a brand is on sale there, so adding a brand is a write to
 * that brand. Staff may add and remove the brands they are assigned to; brands
 * outside their assignment stay exactly as they were. Super administrators
 * choose freely.
 */
export function editableTourBrands(
  auth: { role: string; tenantIds: string[] },
  requested: unknown,
  current: readonly string[] = [],
): string[] {
  const wanted = Array.isArray(requested)
    ? requested.filter((id): id is string => typeof id === 'string' && id.length > 0)
    : [];
  if (auth.role === 'super_admin') return [...new Set(wanted)];
  const mine = new Set(auth.tenantIds);
  return [...new Set([...current.filter((id) => !mine.has(id)), ...wanted.filter((id) => mine.has(id))])];
}
