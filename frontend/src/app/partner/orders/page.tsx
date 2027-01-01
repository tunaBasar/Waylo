'use client';

import { DateField } from '@/components/calendar/DateField';

import { guestLine } from '@/lib/guest';
import { docRoomsText } from '@/lib/booking-document';
import { useEffect, useRef, useState } from 'react';
import { usePartner } from '@/lib/partner-context';
import { canViewFinance } from '@/lib/partner-permissions';
import {
  ORDER_STATUS_LABEL, VOUCHER_STATUS_LABEL, partnerErrorMessage, partnerApi, checkOutOrderItem, checkOutErrorMessage,
  type PartnerOrderItem, type PartnerOrderPage, type PartnerOrderStatus,
} from '@/lib/partner';
import { formatMoney } from '@/lib/partner-car';
import { formatDate } from '@/lib/utils';
import { Button, DataTable, EmptyState, Field, inputClass, LoadingRows, PageHeader, StatusChip, Toolbar } from '@/components/partner/ui';
import { displayItemText } from '@/lib/order-text';
import { packageSaleText } from '@/lib/partner-package-sales';
import { PartnerOrderInvoice } from '@/components/partner/PartnerOrderInvoice';
import { OwnSalesInOrders } from '@/components/partner/OwnSalesInOrders';
import { voucherChipText } from '@/lib/partner-voucher-label';
import { PartnerOpenRequests, PartnerSpecialRequest, findSpecialRequest, usePartnerSpecialRequests } from '@/components/partner/PartnerSpecialRequest';

const PAGE_SIZE = 20;
const VERTICAL_LABEL: Record<string, string> = { HOTEL: 'Otel', CAR: 'Araç', FLIGHT: 'Uçuş', BUS: 'Otobüs', TOUR: 'Tur' };
const CANCEL_LABEL: Record<string, string> = { REFUND: 'İade edildi', NO_REFUND: 'İadesiz iptal' };

function statusTone(s: PartnerOrderStatus): 'success' | 'warning' | 'error' | 'neutral' {
  return s === 'CONFIRMED' ? 'success' : s === 'PENDING' ? 'warning' : 'error';
}

// Hotel stays are date-only (YYYY-MM-DD). formatDate would parse them as UTC midnight and print a fake local time.
const formatDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('tr-TR', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });

function dates(i: PartnerOrderItem): string | null {
  if (i.checkIn && i.checkOut) return `${formatDay(i.checkIn)} - ${formatDay(i.checkOut)}`;
  if (i.pickupAt && i.returnAt) return `${formatDate(i.pickupAt)} - ${formatDate(i.returnAt)}`;
  return null;
}

export default function PartnerOrdersPage() {
  const { organizationId, loading: workspaceLoading, isBusOrg, isTourOrg, isCarRentalOrg, hotelId, membership } = usePartner();
  // s4: the customer's invoice data is for the one who issues the invoice (FINANCE_READ), not for staff or reception
  const invoiceReader = canViewFinance(membership);
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const [reloadTick, setReloadTick] = useState(0);
  const special = usePartnerSpecialRequests(organizationId);
  const key = `${organizationId}|${status}|${from}|${to}|${page}|${reloadTick}`;
  const [result, setResult] = useState<{ key: string; data: PartnerOrderPage | null; error: string | null } | null>(null);

  useEffect(() => {
    if (!organizationId) return;
    let alive = true;
    partnerApi.orders(organizationId, { status, from, to, page, size: PAGE_SIZE })
      .then(res => { if (alive) setResult({ key, data: res.data, error: null }); })
      .catch(e => { if (alive) setResult({ key, data: null, error: partnerErrorMessage(e, 'Siparişler yüklenemedi') }); });
    return () => { alive = false; };
  }, [organizationId, status, from, to, page, key]);

  const [busyItem, setBusyItem] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  // Walkthrough 2026-11-26: one click sent two POSTs in the same millisecond; the first checked out, the second hit
  // the version check and showed "Check-out yapilamadi" for a successful check-out. Guard synchronously.
  const checkOutInFlight = useRef(false);

  async function checkOut(i: PartnerOrderItem) {
    if (!organizationId || checkOutInFlight.current) return;
    checkOutInFlight.current = true;
    setBusyItem(i.orderItemId);
    setActionError(null);
    try {
      await checkOutOrderItem(organizationId, i.orderItemId, i.stayVersion ?? 0);
    } catch (e) {
      setActionError(checkOutErrorMessage(e));
    } finally {
      checkOutInFlight.current = false;
      setBusyItem(null);
      setReloadTick(n => n + 1);
    }
  }

  const loading = result?.key !== key;
  const data = result?.key === key ? result.data : null;
  const error = result?.key === key ? result.error : null;

  if (workspaceLoading) return <LoadingRows />;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div className="space-y-space-lg">
      <PageHeader title="Siparişler" subtitle="İşletmenize ait sipariş kalemleri" />

      <Toolbar>
          <Field label="Durum">
            <select className={inputClass} value={status} onChange={e => { setStatus(e.target.value); setPage(0); }}>
              <option value="">Hepsi</option>
              {(Object.keys(ORDER_STATUS_LABEL) as PartnerOrderStatus[]).map(s => (
                <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>
              ))}
            </select>
          </Field>
          <Field label="Başlangıç">
            <DateField kind="filter" ariaLabel="Başlangıç" value={from} onChange={v => { setFrom(v); setPage(0); }} />
          </Field>
          <Field label="Bitiş">
            <DateField kind="filter" ariaLabel="Bitiş" value={to} onChange={v => { setTo(v); setPage(0); }} min={from || undefined} />
          </Field>
      </Toolbar>

      {actionError && <p role="alert" className="text-sm text-error">{actionError}</p>}
      {organizationId && <PartnerOpenRequests organizationId={organizationId} rows={special.rows} onAnswered={special.reload} />}

      {hotelId && !isBusOrg && !isTourOrg && !isCarRentalOrg && <OwnSalesInOrders hotelId={hotelId} from={from} to={to} today={today} />}

      {loading ? <LoadingRows /> : error ? (
        <EmptyState icon="error" title="Yüklenemedi" description={error} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState icon="receipt_long" title="Sipariş bulunamadı" description="Seçili filtrelere uyan sipariş yok." />
      ) : (
        <div className="space-y-3">
          <DataTable<PartnerOrderItem>
            caption="Sipariş kalemleri"
            rows={data.items}
            rowKey={i => i.orderItemId}
            columns={[
              {
                key: 'item', header: 'Kalem', primary: true,
                cell: i => {
                  const guest = [i.passengerFirstName, i.passengerLastName].filter(Boolean).join(' ');
                  const range = dates(i);
                  const hotelGuest = i.vertical === 'HOTEL' ? guestLine(i.passengerFirstName, i.passengerLastName, i.adults, i.childrenCount) : null;
                  const packageSale = packageSaleText(i);
                  return (
                    <div className="min-w-0">
                      <p className="font-semibold text-on-surface">{displayItemText(i.description)}</p>
                      {packageSale && <p className="mt-1"><StatusChip tone="info" icon="luggage">{packageSale}</StatusChip></p>}
                      <p className="mt-0.5 text-sm font-normal text-on-surface-variant">
                        {VERTICAL_LABEL[i.vertical] ?? i.vertical} · Sipariş tarihi {formatDate(i.orderCreatedAt)}
                      </p>
                      {range && <p className="text-sm font-normal text-on-surface-variant">{range}</p>}
                      {i.vertical === 'HOTEL'
                        ? hotelGuest && <p className="text-sm font-normal text-on-surface-variant">{hotelGuest}</p>
                        : guest && <p className="text-sm font-normal text-on-surface-variant">Misafir/yolcu: {guest}</p>}
                      {i.vertical === 'HOTEL' && docRoomsText(i.roomGuests) && <p className="text-sm font-normal text-on-surface-variant" data-testid="partner-room-guests">{docRoomsText(i.roomGuests)}</p>}
                      {organizationId && <PartnerSpecialRequest organizationId={organizationId} row={findSpecialRequest(special.rows, i.orderItemId)} onAnswered={special.reload} />}
                      {i.orderStatus === 'CONFIRMED' && organizationId && invoiceReader && <PartnerOrderInvoice organizationId={organizationId} orderItemId={i.orderItemId} />}
                    </div>
                  );
                },
              },
              {
                key: 'status', header: 'Durum',
                cell: i => (
                  <span className="inline-flex flex-wrap justify-end gap-1.5 md:justify-start">
                    <StatusChip tone={statusTone(i.orderStatus)}>{ORDER_STATUS_LABEL[i.orderStatus]}</StatusChip>
                    {i.voucherStatus && (
                      <StatusChip tone={i.voucherStatus === 'REDEEMED' ? 'success' : i.voucherStatus === 'ACTIVE' ? 'neutral' : 'warning'}>
                        {voucherChipText(i.voucherStatus, VOUCHER_STATUS_LABEL[i.voucherStatus], i.checkIn ?? i.pickupAt, today)}
                      </StatusChip>
                    )}
                    {i.cancelOutcome && <StatusChip tone="error">{CANCEL_LABEL[i.cancelOutcome] ?? i.cancelOutcome}</StatusChip>}
                  </span>
                ),
              },
              // z3: the server sends no amounts to staff without FINANCE_READ, so both money columns go
              ...(data.items.some(i => i.amount != null) ? [
              { key: 'amount', header: 'Tutar', numeric: true, cell: (i: PartnerOrderItem) => <span className="num-strong">{i.amount == null ? '-' : formatMoney(i.amount, i.currency)}</span> },
              {
                key: 'refund', header: 'İade', numeric: true,
                cell: (i: PartnerOrderItem) => i.refundAmount != null && i.refundAmount > 0 ? <span className="num">{formatMoney(i.refundAmount, i.currency)}</span> : '-',
              }] : []),
              ...(isTourOrg ? [] : [{
                key: 'checkout', header: isBusOrg ? 'Varış' : 'Check-out',
                cell: (i: PartnerOrderItem) => i.vertical === 'HOTEL' && i.checkedOutAt ? <span className="num">{formatDate(i.checkedOutAt)}</span>
                  : isBusOrg && i.vertical === 'BUS' && i.checkOut ? <span className="num">{formatDay(i.checkOut)}</span> : '-',
              }]),
            ]}
            actions={i => i.vertical === 'HOTEL' && i.voucherStatus === 'REDEEMED' && !i.checkedOutAt ? (
              <Button variant="secondary" disabled={busyItem === i.orderItemId} onClick={() => checkOut(i)}>
                {busyItem === i.orderItemId ? 'İşleniyor...' : 'Check-out yap'}
              </Button>
            ) : null}
          />
          <div className="flex items-center justify-between">
            <Button variant="secondary" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Önceki</Button>
            <span className="text-sm text-on-surface-variant">Sayfa {page + 1} / {totalPages} ({data.total} kalem)</span>
            <Button variant="secondary" disabled={page + 1 >= totalPages} onClick={() => setPage(p => p + 1)}>Sonraki</Button>
          </div>
        </div>
      )}
    </div>
  );
}