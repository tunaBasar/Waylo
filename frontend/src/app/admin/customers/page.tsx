'use client';

import { useCallback, useEffect, useState } from 'react';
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
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-space-xs">
          <h2 className="text-xl font-semibold text-on-surface tracking-tight">Müşteriler</h2>
          <span className="bg-secondary-container text-on-secondary-container text-xs font-semibold px-2.5 py-0.5 rounded-full">{customers.length}</span>
        </div>
      </div>

      <div className="relative shadow-sm rounded-xl bg-surface-container-lowest">
        <span aria-hidden="true" className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-outline text-[20px] pointer-events-none">search</span>
        <input value={search} onChange={e => setSearch(e.target.value)}
          className="w-full pl-11 pr-4 py-3 bg-transparent rounded-xl text-on-surface text-sm placeholder:text-outline focus:outline-none"
          placeholder="İsim veya e-posta ara..." />
      </div>

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        <button onClick={() => setTierFilter(null)} className={`px-3 py-1 rounded-full text-xs font-medium shrink-0 transition-colors ${!tierFilter ? 'bg-primary text-on-primary' : 'bg-surface-container-lowest text-on-surface-variant shadow-sm'}`}>Tümü</button>
        {['PLATINUM', 'GOLD', 'SILVER', 'BRONZE'].map(t => (
          <button key={t} onClick={() => setTierFilter(tierFilter === t ? null : t)}
            className={`px-3 py-1 rounded-full text-xs font-medium shrink-0 transition-colors ${tierFilter === t ? (tierConfig[t]?.bg + ' ' + tierConfig[t]?.color) : 'bg-surface-container-lowest text-on-surface-variant shadow-sm'}`}>
            {t}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">{[1,2,3].map(i => <div key={i} className="bg-surface-container-lowest rounded-xl shadow-sm p-4 animate-pulse"><div className="h-5 bg-surface-container rounded w-1/3 mb-2"/><div className="h-4 bg-surface-container rounded w-1/2"/></div>)}</div>
      ) : error ? (
        <div className="text-center py-12" data-testid="load-error"><span aria-hidden="true" className="material-symbols-outlined text-error text-5xl mb-3 block">error</span><p className="text-error text-sm mb-3">{error}</p><button onClick={load} className="px-4 py-2 rounded-full bg-primary text-on-primary text-sm font-medium">Tekrar dene</button></div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12"><span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">people</span><p className="text-on-surface-variant text-sm">Müşteri bulunamadı</p></div>
      ) : (
        <div className="space-y-space-sm">
          {filtered.map(c => {
            const tc = tierConfig[c.tier] || tierConfig.BRONZE;
            const initials = `${c.firstName?.[0] || ''}${c.lastName?.[0] || ''}`.toUpperCase();
            return (
              <div key={c.id} className="bg-surface-container-lowest rounded-xl shadow-sm p-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full bg-primary-fixed flex items-center justify-center text-primary text-sm font-bold">{initials}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-on-surface truncate">{c.firstName} {c.lastName}</p>
                      <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${tc.bg} ${tc.color}`}>{c.tier}</span>
                    </div>
                    <p className="text-xs text-on-surface-variant truncate">{c.email}</p>
                    <div className="flex items-center gap-3 mt-1 text-[10px] text-on-surface-variant">
                      {c.phone && <span className="flex items-center gap-0.5"><span aria-hidden="true" className="material-symbols-outlined text-[12px]">call</span> {c.phone}</span>}
                      <span className="flex items-center gap-0.5"><span aria-hidden="true" className="material-symbols-outlined text-[12px]">star</span> {c.loyaltyPoints.toLocaleString('tr-TR')} puan</span>
                    </div>
                    <LoyaltyAdjust customerId={c.id} points={c.loyaltyPoints}
                      onDone={p => setCustomers(cs => cs.map(x => (x.id === c.id ? { ...x, loyaltyPoints: p } : x)))} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}