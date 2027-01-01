'use client';
import Link from 'next/link';
import { useInitialQuery } from '@/components/admin/useInitialQuery';

import { useCallback, useEffect, useState } from 'react';
import { Button, DataTable, EmptyState, Field, LoadingRows, PageHeader, Toolbar, focusRing, inputClass } from '@/components/panel';
import { cn } from '@/lib/utils';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Customer } from '@/lib/types';
import { LoyaltyAdjust } from '@/components/LoyaltyAdjust';

const tierConfig: Record<string, { color: string; bg: string }> = {
  BRONZE: { color: 'text-on-warning-container', bg: 'bg-warning-container' },
  SILVER: { color: 'text-on-surface-variant', bg: 'bg-surface-container-high' },
  GOLD: { color: 'text-on-primary-fixed-variant', bg: 'bg-primary-fixed' },
  PLATINUM: { color: 'text-on-secondary-container', bg: 'bg-secondary-container' },
};

const chip = cn('inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-xs font-semibold transition-colors active:scale-[0.97] motion-reduce:active:scale-100', focusRing);

function AdminOnly() {
  return (
    <div className="text-center py-12">
      <span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">lock</span>
      <p className="text-on-surface-variant text-sm">Bu sayfa yalnızca yöneticiler içindir</p>
    </div>
  );
}

export default function CustomersPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  useInitialQuery(setSearch);
  const [tierFilter, setTierFilter] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(() => {
    api.get<Customer[]>('/api/customers')
      .then(r => { setCustomers(r.data); setError(null); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Müşteriler yüklenemedi'))
      .finally(() => setLoading(false));
  }, []);
  const load = () => { setLoading(true); fetchAll(); };

  useEffect(() => {
    if (!isAdmin) return;
    fetchAll();
  }, [isAdmin, fetchAll]);

  const filtered = customers.filter(c => {
    const matchSearch = !search || `${c.firstName} ${c.lastName}`.toLowerCase().includes(search.toLowerCase()) || c.email?.toLowerCase().includes(search.toLowerCase());
    const matchTier = !tierFilter || c.tier === tierFilter;
    return matchSearch && matchTier;
  });

  if (!isAdmin) return <AdminOnly />;

  return (
    <div className="space-y-space-md">
      <PageHeader title="Müşteriler" actions={<span className="bg-secondary-container text-on-secondary-container text-xs font-semibold px-2.5 py-0.5 rounded-full">{customers.length}</span>} />

      <Toolbar>
        <Field label="Ara">
          <input value={search} onChange={e => setSearch(e.target.value)} className={inputClass}
            placeholder="İsim veya e-posta ara..." />
        </Field>
        <div role="group" aria-label="Seviye" className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          <button type="button" aria-pressed={!tierFilter} onClick={() => setTierFilter(null)} className={cn(chip, !tierFilter ? 'bg-primary text-on-primary' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high')}>Tümü</button>
          {['PLATINUM', 'GOLD', 'SILVER', 'BRONZE'].map(t => (
            <button type="button" key={t} aria-pressed={tierFilter === t} onClick={() => setTierFilter(tierFilter === t ? null : t)}
              className={cn(chip, tierFilter === t ? (tierConfig[t]?.bg + ' ' + tierConfig[t]?.color) : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high')}>
              {t}
            </button>
          ))}
        </div>
      </Toolbar>

      {loading ? (
        <LoadingRows />
      ) : error ? (
        <div className="text-center py-12" data-testid="load-error"><span aria-hidden="true" className="material-symbols-outlined text-error text-5xl mb-3 block">error</span><p className="text-error text-sm mb-3">{error}</p><Button onClick={load}>Tekrar dene</Button></div>
      ) : (
        <DataTable<Customer>
          caption="Müşteriler"
          rows={filtered}
          rowKey={c => String(c.id)}
          empty={<EmptyState bare icon="people" title="Müşteri bulunamadı" />}
          columns={[
            {
              key: 'name', header: 'Müşteri', primary: true,
              cell: c => {
                const initials = `${c.firstName?.[0] || ''}${c.lastName?.[0] || ''}`.toUpperCase();
                return (
                  <span className="flex items-center gap-3">
                    <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-fixed text-sm font-bold text-primary">{initials}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{c.firstName} {c.lastName}</span>
                      <span className="block truncate text-xs font-normal text-on-surface-variant">{c.email}</span>
                      {c.email && (
                        <span className="flex flex-wrap gap-x-3 text-xs font-normal" data-testid="customer-links">
                          <Link className="inline-flex min-h-11 items-center text-primary underline" href={`/admin/bookings?q=${encodeURIComponent(c.email)}`}>Siparişleri</Link>
                          <Link className="inline-flex min-h-11 items-center text-primary underline" href={`/admin/support?q=${encodeURIComponent(c.email)}`}>Destek talepleri</Link>
                        </span>
                      )}
                    </span>
                  </span>
                );
              },
            },
            {
              key: 'tier', header: 'Seviye',
              cell: c => { const tc = tierConfig[c.tier] || tierConfig.BRONZE; return <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', tc.bg, tc.color)}>{c.tier}</span>; },
            },
            { key: 'phone', header: 'Telefon', cell: c => c.phone || '-' },
            { key: 'points', header: 'Puan', numeric: true, cell: c => `${c.loyaltyPoints.toLocaleString('tr-TR')} puan` },
          ]}
          actions={c => (
            <LoyaltyAdjust customerId={c.id} points={c.loyaltyPoints}
              onDone={p => setCustomers(cs => cs.map(x => (x.id === c.id ? { ...x, loyaltyPoints: p } : x)))} />
          )}
          actionsHeader="Puan düzeltme"
        />
      )}
    </div>
  );
}