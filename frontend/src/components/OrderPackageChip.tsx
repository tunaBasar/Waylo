'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n-context';
import { curatedPackagePaths, tagText, type CuratedPackage } from '@/lib/curated-packages';

const titles = new Map<string, Promise<string | null>>();

/** Public title lookup (GET /api/curated-packages/{id}); an unpublished or missing package gives null, never a guess. */
function loadTitle(id: string): Promise<string | null> {
  let p = titles.get(id);
  if (!p) {
    p = api.get<CuratedPackage>(curatedPackagePaths.get(id)).then(r => r.data?.title ?? null).catch(() => null);
    titles.set(id, p);
  }
  return p;
}

/** D118: "Hazır paket: {title}" on an order that came from a ready-made package. Renders nothing otherwise. */
export function OrderPackageChip({ packageId }: { packageId: string | null | undefined }) {
  const [title, setTitle] = useState<string | null>(null);
  const { t } = useT();
  useEffect(() => {
    let alive = true;
    if (packageId) void loadTitle(packageId).then(t => { if (alive) setTitle(t); });
    return () => { alive = false; };
  }, [packageId]);
  if (!packageId) return null;
  return (
    <p data-testid="order-package-chip"
      className="inline-flex w-fit items-center rounded-lg bg-secondary-container px-3 py-1 text-sm font-medium text-on-secondary-container">
      {title ? tagText(title, t) : t('Hazır paket')}
    </p>
  );
}
