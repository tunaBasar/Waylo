import { useEffect, useState } from 'react';
import { api } from '@/api';
import { curatedPackagePaths, tagText, type CuratedPackage } from '@/features/packages/curatedPackages';
import { StatusPill } from '@/components/StatusPill';
import { useT } from '@/i18n/LanguageContext';

const titles = new Map<string, Promise<string | null>>();

/** Public title lookup (GET /api/curated-packages/{id}); an unpublished or missing package gives null, never a guess. */
export function loadPackageTitle(id: string): Promise<string | null> {
  let p = titles.get(id);
  if (!p) {
    p = api.get<CuratedPackage>(curatedPackagePaths.get(id)).then((r) => r?.title ?? null).catch(() => null);
    titles.set(id, p);
  }
  return p;
}

/** The order API returns curatedPackageId (contract 4.4); read it without depending on the shared Order type. */
export function packageIdOf(order: object): string | null {
  const v = (order as { curatedPackageId?: string | null }).curatedPackageId;
  return v ? v : null;
}

export function usePackageTitle(packageId: string | null): string | null {
  const [title, setTitle] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (packageId) void loadPackageTitle(packageId).then((t) => { if (alive) setTitle(t); });
    return () => { alive = false; };
  }, [packageId]);
  return packageId ? title : null;
}

/** D118: "Hazır paket: {title}" on an order that came from a ready-made package. Renders nothing otherwise. */
export function OrderPackageTag({ order }: { order: object }) {
  const id = packageIdOf(order);
  const title = usePackageTitle(id);
  const { t } = useT();
  return id ? <StatusPill tone="neutral" text={title ? tagText(title, t) : t('Hazır paket')} /> : null;
}
