'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { adminApi } from '@/lib/admin';
import { Card, LoadingRows } from '@/components/partner/ui';
import { Notice } from '@/components/Notice';
import { Suspense } from 'react';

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
      <h2 className="text-xl font-semibold text-on-surface tracking-tight">Platform genel bakış</h2>
      {failed.length > 0 && (
        <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">Yüklenemedi: {failed.join(', ')}</p>
      )}
      {loading ? <LoadingRows /> : (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-space-sm">
          {stats.filter(s => counts[s.key] !== undefined).map(s => (
            <Link key={s.key} href={s.href}>
              <Card className="p-space-sm hover:shadow-md transition-shadow">
                <span aria-hidden="true" className="material-symbols-outlined text-primary text-[20px]">{s.icon}</span>
                <p className="text-xs text-on-surface-variant mt-1">{s.label}</p>
                <p className="text-2xl font-bold text-on-surface tracking-tight">{counts[s.key]}</p>
              </Card>
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}