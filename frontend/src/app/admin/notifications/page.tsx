'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, DataTable, EmptyState, LoadingRows, PageHeader, StatusChip, Toolbar, type Tone } from '@/components/panel';
import { FilterChips, chipClass } from '@/components/admin/FilterChips';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  NOTIFICATION_STATUS, NOTIFICATION_TABS, canRetry, pagedPath, nextAttemptText, shownText,
  type NotificationStatus, type NotificationTab, type NotificationTone,
} from '@/lib/notifications';
import type { Notification } from '@/lib/types';
import { adminPage } from '@/lib/admin-paging';
import { MoreRows } from '@/components/admin/MoreRows';

type AdminNotification = Omit<Notification, 'status'> & {
  status: NotificationStatus;
  nextAttemptAt: string | null;
  lastError: string | null;
};

const typeIcons: Record<string, string> = { EMAIL: 'mail', SMS: 'sms', PUSH: 'notifications_active' };
const CHIP_TONE: Record<NotificationTone, Tone> = { success: 'success', info: 'info', error: 'error', muted: 'neutral', warning: 'warning' };

function AdminOnly() {
  return (
    <div className="text-center py-12">
      <span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">lock</span>
      <p className="text-on-surface-variant text-sm">Bu sayfa yalnızca yöneticiler içindir</p>
    </div>
  );
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [notifs, setNotifs] = useState<AdminNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<string | null>(null);
  const [tab, setTab] = useState<NotificationTab>('ALL');
  const [retrying, setRetrying] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await adminPage<AdminNotification>(pagedPath(tab), 0);
      setNotifs(r.items);
      setTotal(r.total);
      setPage(0);
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Bildirimler yüklenemedi');
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    if (!isAdmin) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    void load();
  }, [isAdmin, load]);

  async function retry(id: string) {
    setRetrying(id);
    setMessage(null);
    try {
      await api.post(`/api/notifications/${id}/retry`, {});
      setMessage({ ok: true, text: 'Yeniden deneme başlatıldı' });
      await load();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Yeniden deneme başarısız' });
    } finally {
      setRetrying(null);
    }
  }

  async function loadMore() {
    setMore(true);
    try {
      const r = await adminPage<AdminNotification>(pagedPath(tab), page + 1);
      setNotifs(prev => [...prev, ...r.items.filter(n => !prev.some(p => p.id === n.id))]);
      setTotal(r.total);
      setPage(page + 1);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Bildirimler yüklenemedi');
    } finally {
      setMore(false);
    }
  }

  const filtered = notifs.filter(n => !typeFilter || n.type === typeFilter);

  if (!isAdmin) return <AdminOnly />;

  return (
    <div className="space-y-space-md">
      <PageHeader title="Bildirimler" actions={<span className="bg-primary-fixed text-primary text-xs font-semibold px-2.5 py-0.5 rounded-full tabular-nums">{total}</span>} />

      <p className="text-xs text-on-surface-variant">Başarısız e-posta ve push bildirimleri otomatik olarak 1 dk, 5 dk, 30 dk, 2 sa ve 12 sa sonra yeniden denenir; 5 denemeden sonra &apos;Vazgeçildi&apos; olur.</p>

      <Toolbar>
        <FilterChips label="Durum" options={NOTIFICATION_TABS} value={tab} onChange={setTab} />
        <div role="group" aria-label="Tür" className="flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={!typeFilter} onClick={() => setTypeFilter(null)} className={chipClass(!typeFilter)}>Tümü</button>
          {['EMAIL', 'SMS', 'PUSH'].map(t => (
            <button type="button" key={t} aria-pressed={typeFilter === t} onClick={() => setTypeFilter(typeFilter === t ? null : t)}
              className={`${chipClass(typeFilter === t)} gap-1`}>
              <span aria-hidden="true" className="material-symbols-outlined text-[16px]">{typeIcons[t]}</span> {t}
            </button>
          ))}
        </div>
      </Toolbar>

      {message && <p role="status" className={`text-xs font-medium ${message.ok ? 'text-primary' : 'text-error'}`}>{message.text}</p>}
      {loadError && <p role="alert" className="text-xs font-medium text-error">{loadError}</p>}

      {loading ? <LoadingRows /> : (
        <DataTable<AdminNotification>
          caption="Bildirimler"
          rows={filtered}
          rowKey={n => n.id}
          empty={<EmptyState bare icon="notifications_off" title="Bildirim bulunamadı" />}
          columns={[
            {
              key: 'subject', header: 'Bildirim', primary: true,
              cell: n => (
                <span className="flex items-start gap-3">
                  <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-fixed">
                    <span aria-hidden="true" className="material-symbols-outlined text-lg text-primary">{typeIcons[n.type] || 'mail'}</span>
                  </span>
                  <span className="min-w-0 max-w-md space-y-0.5">
                    <span className="block truncate text-sm font-semibold text-on-surface">{shownText(n.subject) || 'Bildirim'}</span>
                    {shownText(n.recipient) && <span className="block break-all text-xs font-normal text-on-surface-variant">{shownText(n.recipient)}</span>}
                    <span className="block text-xs font-normal text-on-surface-variant line-clamp-2">{shownText(n.body)}</span>
                    {shownText(n.lastError) && <span className="block break-all text-xs font-normal text-error">{shownText(n.lastError)}</span>}
                  </span>
                </span>
              ),
            },
            {
              key: 'status', header: 'Durum',
              cell: n => {
                const sc = NOTIFICATION_STATUS[n.status] ?? NOTIFICATION_STATUS.PENDING;
                return (
                  <span className="inline-flex flex-col items-end gap-1 md:items-start">
                    <StatusChip tone={CHIP_TONE[sc.tone]}>{sc.label}</StatusChip>
                    {n.status === 'FAILED' && <span className="text-xs text-on-surface-variant">Sonraki deneme: {nextAttemptText(n.nextAttemptAt)}</span>}
                  </span>
                );
              },
            },
            { key: 'type', header: 'Tür', cell: n => <span>{n.type} · Deneme: <span className="tabular-nums">{n.retryCount}</span></span> },
            {
              key: 'date', header: 'Tarih', numeric: true,
              cell: n => (n.sentAt ? new Date(n.sentAt).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' }) : new Date(n.createdAt).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' })),
            },
          ]}
          actions={n => canRetry(n.status) ? (
            <Button variant="secondary" icon="refresh" onClick={() => retry(n.id)} disabled={retrying !== null}>
              {retrying === n.id ? 'Deneniyor...' : 'Şimdi yeniden dene'}
            </Button>
          ) : null}
        />
      )}
      {!loading && notifs.length > 0 && <MoreRows shown={notifs.length} total={total} noun="bildirim" busy={more} onMore={() => void loadMore()} />}
    </div>
  );
}
