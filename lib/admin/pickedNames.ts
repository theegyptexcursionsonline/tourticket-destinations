import type { PickerOption } from '@/components/admin/ListingPicker';

/**
 * The chosen listings when their names could not be read. They must stay in the picker: it hands
 * back the whole list on every change, so a missing one would be removed from the page on Save.
 */
export function withoutNames(ids: string[], what: string, kind?: string): PickerOption[] {
  return ids.map((id) => ({ id, title: `${what} (name could not be loaded)`, ...(kind ? { kind } : {}) }));
}
