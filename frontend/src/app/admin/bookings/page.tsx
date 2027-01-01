'use client';
import { useInitialQuery } from '@/components/admin/useInitialQuery';

import { DateField } from '@/components/calendar/DateField';
import { Button, DataTable, EmptyState, Field, LoadingRows, PageHeader, StatusChip, Toolbar, inputClass, type Tone } from '@/components/panel';

import { useEffect, useState } from 'react';
import { adminApi, type AdminOrder, type AdminOrderPage } from '@/lib/admin';
import { ORDER_VERTICAL_LABEL } from '@/lib/admin-labels';
import { useAuth } from '@/lib/auth';
import { displayItemText } from '@/lib/order-text';
import { orderSearchMode } from '@/lib/admin-review';
import { orgLabel, orgNameMap } from '@/lib/org-names';
import { customerLine, useUsers } from '@/components/admin/useUsers';

const statusConfig: Record<string, { label: string; tone: Tone }> = {
  CONFIRMED: { label: 'Onaylandı', tone: 'success' },
  PENDING: { label: 'Beklemede', tone: 'warning' },
  CANCELLED: { label: 'İptal', tone: 'error' },
  FAILED: { label: 'Başarısız', tone: 'error' },
  EXPIRED: { label: 'Süresi doldu', tone: 'neutral' },
};
const paymentLabel: Record<string, string> = {
  UNPAID: 'Ödenmedi', PAID: 'Ödendi', PARTIALLY_REFUNDED: 'Kısmi iade', REFUNDED: 'İade edildi',
};
const verticalLabel = ORDER_VERTICAL_LABEL;
const PAGE_SIZE = 20;

function AdminOnly() {
  return (
    <div className="text-center py-12">
      <span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">lock</span>
      <p className="text-on-surface-variant text-sm">Bu sayfa yalnızca yöneticiler içindir</p>
    </div>
  );
}

export default function BookingsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [data, setData] = useState<AdminOrderPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState('');
  const [vertical, setVertical] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const [reload, setReload] = useState(0);
  const [actionMsg, setActionMsg] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  useInitialQuery(setQuery);
  const [orgNames, setOrgNames] = useState<Record<string, string>>({});
  const customers = useUsers((data?.items ?? []).map(o => o.customerId));

  useEffect(() => {
    const t = setTimeout(() => { setDebounced(query.trim()); setPage(0); }, 400);
    return () => clearTimeout(t);
  }, [query]);

  // company names of the order items (one page of every non archived organization)
  useEffect(() => {
    let alive = true;
    adminApi.organizations('ALL').then(r => { if (alive) setOrgNames(orgNameMap([r.data ?? []])); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  // FLIGHT-AGENT 1.4: the airline cancelled the flight, so fare and service fee go back to the customer
  async function airlineCancel(o: AdminOrder) {
    if (busyId) return;
    if (!window.confirm('Havayolu bu uçuşu iptal etti mi? Müşteriye bilet bedeli ve hizmet bedeli tam iade edilir.')) return;
    setBusyId(o.id); setActionMsg('');
    try {
      await adminApi.airlineCancel(o.id);
      setActionMsg(`#${o.id.slice(0, 8)}: uçuş bedeli ve hizmet bedeli iade edildi.`);
      setReload(r => r + 1);
    } catch {
      setActionMsg(`#${o.id.slice(0, 8)}: iade yapılamadı, tekrar deneyin.`);
    } finally { setBusyId(null); }
  }

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    setLoading(true);
    // 5.6: an 8 character order number goes to the server as code, a name or e-mail is first resolved to user ids
    const mode = orderSearchMode(debounced);
    const request = async (): Promise<AdminOrderPage> => {
      if (mode.kind === 'code') return (await adminApi.orders({ status, vertical, from, to, code: mode.code, page, size: PAGE_SIZE })).data;
      if (mode.kind === 'customer') {
        const ids = ((await adminApi.searchUsers(mode.text)).data ?? []).map(u => u.id);
        if (ids.length === 0) return { items: [], page: 0, size: PAGE_SIZE, total: 0 };
        return (await adminApi.orders({ status, vertical, from, to, customerIds: ids.join(','), page, size: PAGE_SIZE })).data;
      }
      return (await adminApi.orders({ status, vertical, from, to, page, size: PAGE_SIZE })).data;
    };
    request()
      .then(r => { if (!cancelled) { setData(r); setFailed(false); } })
      .catch(() => { if (!cancelled) setFailed(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [isAdmin, status, vertical, from, to, page, reload, debounced]);
  /* eslint-enable react-hooks/set-state-in-effect */

  if (!isAdmin) return <AdminOnly />;
  const orders: AdminOrder[] = data?.items ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const money = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2 });

  return (
    <div className="space-y-space-md">
      <PageHeader title="Siparişler" actions={data && <span className="bg-primary-fixed text-primary text-xs font-semibold px-2.5 py-0.5 rounded-full tabular-nums">{data.total}</span>} />

      <Toolbar>
        <Field label="Müşteri ara" hint="Ad, e-posta ya da 8 haneli sipariş no">
          <input type="search" className={inputClass} value={query} onChange={e => setQuery(e.target.value)} placeholder="Örnek: Ayşe Yılmaz" />
        </Field>
        <Field label="Durum">
          <select aria-label="Durum" value={status} onChange={e => { setStatus(e.target.value); setPage(0); }} className={inputClass}>
            <option value="">Tüm durumlar</option>
            {Object.entries(statusConfig).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="Hizmet türü">
          <select aria-label="Hizmet türü" value={vertical} onChange={e => { setVertical(e.target.value); setPage(0); }} className={inputClass}>
            <option value="">Tüm hizmet türleri</option>
            {Object.entries(verticalLabel).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Başlangıç"><DateField kind="filter" ariaLabel="Başlangıç" value={from} onChange={v => { setFrom(v); setPage(0); }} /></Field>
        <Field label="Bitiş"><DateField kind="filter" ariaLabel="Bitiş" value={to} onChange={v => { setTo(v); setPage(0); }} min={from || undefined} /></Field>
      </Toolbar>

      {failed && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">Siparişler yüklenemedi</p>}
      {actionMsg && <p role="status" className="rounded-lg bg-surface-container px-3 py-2 text-sm text-on-surface">{actionMsg}</p>}
      {loading ? (
        <LoadingRows />
      ) : (
        <DataTable<AdminOrder>
          caption="Siparişler"
          rows={orders}
          rowKey={o => o.id}
          empty={<EmptyState bare icon="inventory_2" title="Sipariş bulunamadı" />}
          columns={[
            {
              key: 'id', header: 'Sipariş', primary: true,
              cell: o => (
                <span className="block">
                  <span className="block font-semibold" title={o.id}>#{o.id.slice(0, 8)}</span>
                  <span className="block text-xs font-normal text-on-surface-variant">{new Date(o.createdAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}</span>
                  <span className="block text-xs font-normal text-on-surface" data-testid="order-customer">
                    {customerLine(customers, o.customerId)}
                  </span>
                </span>
              ),
            },
            {
              key: 'items', header: 'Kalemler',
              cell: o => (
                <ul className="space-y-1 text-xs text-on-surface-variant">
                  {o.items.map(i => (
                    <li key={i.id} className="flex justify-between gap-3">
                      <span><span className="font-medium text-on-surface">{verticalLabel[i.vertical] ?? i.vertical}</span> · {displayItemText(i.description)}{i.supplierOrganizationId ? ` · ${orgLabel(orgNames, i.supplierOrganizationId)}` : ''}{i.promoCode ? ` · ${i.promoCode}` : ''}{i.cancelOutcome === 'REFUND' ? ' · iade' : ''}</span>
                      <span className="tabular-nums">{money(i.netAmount)}</span>
                    </li>
                  ))}
                </ul>
              ),
            },
            {
              key: 'status', header: 'Durum',
              cell: o => {
                const sc = statusConfig[o.status] ?? { label: o.status, tone: 'neutral' as Tone };
                return (
                  <span className="inline-flex flex-wrap justify-end gap-1.5 md:justify-start">
                    <StatusChip tone={sc.tone}>{sc.label}</StatusChip>
                    <StatusChip tone={o.paymentState === 'PAID' ? 'success' : o.paymentState === 'UNPAID' ? 'warning' : 'info'} icon="payments">{paymentLabel[o.paymentState] ?? o.paymentState}</StatusChip>
                  </span>
                );
              },
            },
            { key: 'total', header: 'Toplam', numeric: true, cell: o => <span className="font-bold text-primary">{money(o.totalAmount)} {o.currency}</span> },
          ]}
          actions={o => o.status === 'CONFIRMED' && o.items.some(i => i.vertical === 'FLIGHT' && !i.cancelOutcome) ? (
            <Button variant="danger" disabled={busyId === o.id} onClick={() => void airlineCancel(o)} data-testid="airline-cancel">
              {busyId === o.id ? 'İşleniyor...' : 'Havayolu iptal etti'}
            </Button>
          ) : null}
        />
      )}

      <div className="flex items-center justify-between">
        <Button variant="secondary" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Önceki</Button>
        <span className="text-xs text-on-surface-variant">Sayfa {page + 1} / {pages}</span>
        <Button variant="secondary" disabled={page + 1 >= pages} onClick={() => setPage(p => p + 1)}>Sonraki</Button>
      </div>
    </div>
  );
}