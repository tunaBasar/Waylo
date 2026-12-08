'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { OrderCheckin, OrderCheckinPage } from '@/lib/types';

const statusConfig: Record<string, { label: string; class: string; icon: string }> = {
  CHECKED_IN: { label: 'Check-in', class: 'bg-success-container text-on-success-container', icon: 'check_circle' },
  BOARDING_PASS_ISSUED: { label: 'Biniş Kartı', class: 'bg-primary-fixed text-primary', icon: 'confirmation_number' },
  BOARDED: { label: 'Binildi', class: 'bg-success text-on-success', icon: 'flight_takeoff' },
  NOT_CHECKED_IN: { label: 'Bekleniyor', class: 'bg-surface-container text-on-surface-variant', icon: 'schedule' },
  CANCELLED: { label: 'İptal', class: 'bg-error-container text-on-error-container', icon: 'cancel' },
};


function AdminOnly() {
  return (
    <div className="text-center py-12">
      <span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">lock</span>
      <p className="text-on-surface-variant text-sm">Bu sayfa yalnızca yöneticiler içindir</p>
    </div>
  );
}

export default function CheckinsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [checkins, setCheckins] = useState<OrderCheckin[]>([])
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);;
  const [loading, setLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback(() => {
    api.get<OrderCheckinPage>(`/api/admin/checkins?page=${page}&size=20`)
      .then(r => { setCheckins(r.data.items); setTotal(r.data.total); setError(null); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Check-in kayıtları yüklenemedi'))
      .finally(() => setLoading(false));
  }, [page]);
  const load = () => { setLoading(true); fetchPage(); };

  useEffect(() => {
    if (!isAdmin) return;
    fetchPage();
  }, [isAdmin, fetchPage]);

  if (!isAdmin) return <AdminOnly />;

  return (
    <div className="space-y-space-md">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-space-xs">
          <h2 className="text-xl font-semibold text-on-surface tracking-tight">Check-in İşlemleri</h2>
          <span className="bg-secondary-container text-on-secondary-container text-xs font-semibold px-2.5 py-0.5 rounded-full">{total}</span>
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-3 gap-space-xs">
        {[
          { label: 'Check-in', value: checkins.filter(c => c.status === 'CHECKED_IN').length, icon: 'how_to_reg', color: 'text-success' },
          { label: 'Binildi', value: checkins.filter(c => c.status === 'BOARDED').length, icon: 'flight_takeoff', color: 'text-primary' },
          { label: 'Bekleyen', value: checkins.filter(c => c.status === 'NOT_CHECKED_IN').length, icon: 'schedule', color: 'text-outline' },
        ].map(s => (
          <div key={s.label} className="bg-surface-container-lowest rounded-xl p-3 shadow-sm text-center">
            <span aria-hidden="true" className={`material-symbols-outlined ${s.color} text-xl mb-1 block`}>{s.icon}</span>
            <p className="text-lg font-bold text-on-surface">{s.value}</p>
            <p className="text-[10px] text-on-surface-variant">{s.label}</p>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">{[1,2,3].map(i => <div key={i} className="bg-surface-container-lowest rounded-xl shadow-sm p-4 animate-pulse"><div className="h-5 bg-surface-container rounded w-1/3 mb-2"/><div className="h-4 bg-surface-container rounded w-1/2"/></div>)}</div>
      ) : error ? (
        <div className="text-center py-12" data-testid="load-error"><span aria-hidden="true" className="material-symbols-outlined text-error text-5xl mb-3 block">error</span><p className="text-error text-sm mb-3">{error}</p><button onClick={load} className="px-4 py-2 rounded-full bg-primary text-on-primary text-sm font-medium">Tekrar dene</button></div>
      ) : checkins.length === 0 ? (
        <div className="text-center py-12"><span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">airplane_ticket</span><p className="text-on-surface-variant text-sm">Check-in bulunamadı</p></div>
      ) : (
        <div className="space-y-space-sm">
          {checkins.map(c => {
            const sc = statusConfig[c.status] || statusConfig.NOT_CHECKED_IN;
            return (
              <div key={c.id} className="bg-surface-container-lowest rounded-xl shadow-sm p-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 rounded-lg bg-secondary-container flex items-center justify-center">
                      <span aria-hidden="true" className="material-symbols-outlined text-secondary text-lg">{sc.icon}</span>
                    </div>
                    <div>
                      <p className="text-sm font-bold text-on-surface">Uçuş: {c.flightNumber ?? '-'} · {c.passengerName ?? '-'}</p>
                      <p className="text-[10px] text-on-surface-variant">PNR: {c.pnr ?? '-'}</p>
                    </div>
                  </div>
                  <span className={`text-[10px] font-bold uppercase px-2.5 py-1 rounded-full ${sc.class}`}>{sc.label}</span>
                </div>
                <div className="flex items-center gap-3 text-xs text-on-surface-variant">
                  {c.seatNumber && (
                    <span className="flex items-center gap-1"><span aria-hidden="true" className="material-symbols-outlined text-[14px]">airline_seat_recline_normal</span> Koltuk: {c.seatNumber}</span>
                  )}
                  {c.checkedInAt && (
                    <span className="flex items-center gap-1"><span aria-hidden="true" className="material-symbols-outlined text-[14px]">schedule</span> {new Date(c.checkedInAt).toLocaleString('tr-TR')}</span>
                  )}
                </div>
              </div>
            );
          })}
          <div className="flex items-center justify-between text-xs text-on-surface-variant">
            <button type="button" disabled={page === 0} onClick={() => setPage(p => p - 1)} className="disabled:opacity-40">Önceki</button>
            <span>Sayfa {page + 1}</span>
            <button type="button" disabled={(page + 1) * 20 >= total} onClick={() => setPage(p => p + 1)} className="disabled:opacity-40">Sonraki</button>
          </div>
        </div>
      )}
    </div>
  );
}