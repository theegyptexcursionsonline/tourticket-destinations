'use client';

import React from 'react';
import { Link } from '@/i18n/navigation';
import { getTenantCategoryHref } from '@/lib/tenantNavigation';

export interface TripKind {
  _id?: unknown;
  name?: string;
  slug?: string;
  urlType?: string;
  parentPage?: unknown;
  tourCount?: number;
}

/** Only kinds this site sells: a fixed list offered "Diving" in Luxor and led to an empty answer. */
export function kindsWithTrips(kinds: readonly TripKind[] | undefined, limit = 6): TripKind[] {
  return (kinds ?? [])
    .filter((kind) => kind?.name && kind.slug && (Number(kind.tourCount) || 0) > 0)
    .sort((a, b) => Number(b.tourCount) - Number(a.tourCount))
    .slice(0, limit);
}

/** The kinds of trip a guest can open before typing anything. */
export default function TripKinds({ title, kinds, onOpen }: { title: string; kinds?: readonly TripKind[]; onOpen?: () => void }) {
  const shown = kindsWithTrips(kinds);
  if (shown.length === 0) return null;
  return (
    <div className="p-5 text-start md:p-6">
      <p className="mb-3 text-sm font-bold text-gray-900">{title}</p>
      <div className="flex flex-wrap gap-2.5">
        {shown.map((kind) => (
          <Link
            key={kind.slug}
            href={getTenantCategoryHref(kind as Parameters<typeof getTenantCategoryHref>[0])}
            onClick={onOpen}
            className="rounded-xl border-2 border-gray-100 bg-white px-4 py-2.5 text-xs font-semibold text-gray-700 transition-colors hover:border-blue-300 hover:text-blue-700"
          >
            {kind.name}
          </Link>
        ))}
      </div>
    </div>
  );
}
