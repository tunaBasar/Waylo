'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, DataTable, EmptyState, LoadingRows, PageHeader, StatCard, StatusChip, type Tone } from '@/components/panel';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { OrderCheckin, OrderCheckinPage } from '@/lib/types';

const statusConfig: Record<string, { label: string; tone: Tone; icon: string }> = {
  CHECKED_IN: { label: 'Check-in', tone: 'success', icon: 'check_circle' },
  BOARDING_PASS_ISSUED: { label: 'Biniş Kartı', tone: 'info', icon: 'confirmation_number' },
  BOARDED: { label: 'Binildi', tone: 'success', icon: 'flight_takeoff' },
  NOT_CHECKED_IN: { label: 'Bekleniyor', tone: 'neutral', icon: 'schedule' },
  CANCELLED: { label: 'İptal', tone: 'error', icon: 'cancel' },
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
  const [checkins, setCheckins] = useState<OrderCheckin[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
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
      <PageHeader title="Check-in İşlemleri" actions={<span className="bg-secondary-container text-on-secondary-container text-xs font-semibold px-2.5 py-0.5 rounded-full tabular-nums">{total}</span>} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Check-in" icon="how_to_reg" value={checkins.filter(c => c.status === 'CHECKED_IN').length} />
        <StatCard label="Binildi" icon="flight_takeoff" value={checkins.filter(c => c.status === 'BOARDED').length} />
        <StatCard label="Bekleyen" icon="schedule" value={checkins.filter(c => c.status === 'NOT_CHECKED_IN').length} />
      </div>

      {loading ? (
        <LoadingRows />
      ) : error ? (
        <div className="text-center py-12" data-testid="load-error"><span aria-hidden="true" className="material-symbols-outlined text-error text-5xl mb-3 block">error</span><p className="text-error text-sm mb-3">{error}</p><Button onClick={load}>Tekrar dene</Button></div>
      ) : (
        <>
          <DataTable<OrderCheckin>
            caption="Check-in işlemleri"
            rows={checkins}
            rowKey={c => String(c.id)}
            empty={<EmptyState bare icon="airplane_ticket" title="Check-in bulunamadı" />}
            columns={[
              {
                key: 'flight', header: 'Uçuş ve yolcu', primary: true,
                cell: c => (
                  <span className="block">
                    <span className="block font-semibold">Uçuş: {c.flightNumber ?? '-'} · {c.passengerName ?? '-'}</span>
                    <span className="block text-xs font-normal text-on-surface-variant">PNR: {c.pnr ?? '-'}</span>
                  </span>
                ),
              },
              {
                key: 'status', header: 'Durum',
                cell: c => { const sc = statusConfig[c.status] || statusConfig.NOT_CHECKED_IN; return <StatusChip tone={sc.tone} icon={sc.icon}>{sc.label}</StatusChip>; },
              },
              { key: 'seat', header: 'Koltuk', cell: c => c.seatNumber || '-' },
              { key: 'time', header: 'Check-in zamanı', cell: c => (c.checkedInAt ? new Date(c.checkedInAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' }) : '-') },
            ]}
          />
          {checkins.length > 0 && (
            <div className="flex items-center justify-between">
              <Button variant="secondary" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Önceki</Button>
              <span className="text-xs text-on-surface-variant">Sayfa {page + 1}</span>
              <Button variant="secondary" disabled={(page + 1) * 20 >= total} onClick={() => setPage(p => p + 1)}>Sonraki</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
