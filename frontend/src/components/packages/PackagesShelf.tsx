'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { curatedPackagePaths, PACKAGE_ALL_TEXT, PACKAGE_SHELF_TITLE, type CuratedPackage, type CuratedPackagePage } from '@/lib/curated-packages';
import { PackageCard } from './PackageCard';

/** Home section "Hazır paketler": max 6 published packages; hidden while loading, when empty and on error. */
export function PackagesShelf() {
  const [items, setItems] = useState<CuratedPackage[]>([]);
  useEffect(() => {
    let alive = true;
    api.get<CuratedPackagePage>(curatedPackagePaths.list({ size: 6 }))
      .then(r => { if (alive) setItems(Array.isArray(r.data?.items) ? r.data.items.slice(0, 6) : []); })
      .catch(() => { /* section stays hidden */ });
    return () => { alive = false; };
  }, []);
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="packages-title" data-testid="home-packages">
      <div className="mb-3 flex items-end justify-between gap-3">
        <h2 id="packages-title" className="text-xl font-semibold tracking-tight text-on-surface">{PACKAGE_SHELF_TITLE}</h2>
        <Link href="/paketler" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline">
          {PACKAGE_ALL_TEXT}
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">arrow_forward</span>
        </Link>
      </div>
      <ul className="grid gap-space-md sm:grid-cols-2 lg:grid-cols-3">
        {items.map(p => <li key={p.id}><PackageCard pkg={p} /></li>)}
      </ul>
    </section>
  );
}
