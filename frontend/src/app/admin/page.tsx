'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { adminApi } from '@/lib/admin';
import { LoadingRows, PageHeader, StatCard } from '@/components/panel';
import { Notice } from '@/components/Notice';
import { Suspense } from 'react';
import Link from 'next/link';
import { PACKAGE_SHELF_TITLE, curatedPackagePaths } from '@/lib/curated-packages';

interface Stat { key: string; label: string; icon: string; href: string; load: () => Promise<number> }

const len = (p: Promise<{ data: unknown[] }>) => p.then(r => r.data.length);

const stats: Stat[] = [
  { key: 'pending', label: 'Onay bekleyen işletme', icon: 'domain', href: '/admin/organizations', load: () => len(adminApi.organizations('PENDING')) },
  { key: 'flights', label: 'Yaklaşan uçuşlar', icon: 'flight', href: '/admin/flights', load: () => adminApi.flights({ upcoming: true, size: 1 }).then(r => r.total) },
  { key: 'airports', label: 'Havalimanları', icon: 'flight_takeoff', href: '/admin/airports', load: () => len(adminApi.airports()) },
  { key: 'vehicles', label: 'Araçlar', icon: 'directions_car', href: '/admin/vehicles', load: () => len(api.get<unknown[]>('/api/admin/car-vehicles')) },
  { key: 'bookings', label: 'Rezervasyonlar', icon: 'confirmation_number', href: '/admin/bookings', load: () => adminApi.orders({ size: 1 }).then(r => r.data.total) },
  { key: 'customers', label: 'Müşteriler', icon: 'group', href: '/admin/customers', load: () => len(api.get<unknown[]>('/api/customers')) },
];

/** D118: packages waiting for review; hidden when the call fails. */
function PendingPackagesCard() {
  const [total, setTotal] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.get<{ total: number }>(curatedPackagePaths.adminList({ status: 'PENDING_REVIEW', size: 1 }))
      .then(r => { if (!cancelled) setTotal(r.data.total); })
      .catch(() => { if (!cancelled) setTotal(null); });
    return () => { cancelled = true; };
  }, []);
  if (total === null) return null;
  return (
    <section aria-label={PACKAGE_SHELF_TITLE} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-4">
      <div>
        <h2 className="font-semibold text-on-surface">{PACKAGE_SHELF_TITLE}</h2>
        <p className="mt-1 text-sm text-on-surface-variant">{total > 0 ? `İncelemedeki paketler: ${total.toLocaleString('tr-TR')}` : 'İncelemede bekleyen paket yok.'}</p>
      </div>
      <Link href="/admin/packages" className="inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover active:bg-primary-pressed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">Paketleri aç</Link>
    </section>
  );
}

export default function AdminOverview() {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [failed, setFailed] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled(stats.map(s => s.load())).then(results => {
      if (cancelled) return;
      const next: Record<string, number> = {};
      const bad: string[] = [];
      results.forEach((r, i) => { if (r.status === 'fulfilled') next[stats[i].key] = r.value; else bad.push(stats[i].label); });
      setCounts(next);
      setFailed(bad);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="space-y-space-md">
      <Suspense fallback={null}><Notice /></Suspense>
      <PageHeader title="Platform genel bakış" />
      {failed.length > 0 && (
        <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">Yüklenemedi: {failed.join(', ')}</p>
      )}
      {loading ? <LoadingRows /> : (
        <section aria-label="Sayılar" className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-space-sm">
          {stats.filter(s => counts[s.key] !== undefined).map(s => (
            <StatCard key={s.key} href={s.href} icon={s.icon} label={s.label} value={counts[s.key].toLocaleString('tr-TR')} />
          ))}
        </section>
      )}
      <PendingPackagesCard />
    </div>
  );
}
