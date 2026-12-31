'use client';

import { Fragment, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { INVOICE_KIND_LABEL, INVOICE_TITLE, invoiceLines, type OrderInvoice } from '@/lib/invoice';

/**
 * DECISIONS-3112-CONTRACT 7.1 seller view: the invoice data of a paid order with one of the organization's items, loaded on
 * demand (the server refuses unpaid and foreign orders). The seller issues the invoice, Waylo does not.
 */
export function PartnerOrderInvoice({ organizationId, orderItemId }: { organizationId: string; orderItemId: string }) {
  const [invoice, setInvoice] = useState<OrderInvoice | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const toggle = async () => {
    if (open) { setOpen(false); return; }
    setOpen(true);
    if (invoice) return;
    setBusy(true);
    setMsg(null);
    try {
      setInvoice((await api.get<OrderInvoice>(
        `/api/partner/organizations/${encodeURIComponent(organizationId)}/order-items/${encodeURIComponent(orderItemId)}/invoice`)).data);
    } catch (err) {
      setMsg(err instanceof ApiError && err.status === 404 ? 'Fatura bilgisi yalnızca ödenmiş siparişlerde görünür.' : 'Fatura bilgisi yüklenemedi.');
    } finally {
      setBusy(false);
    }
  };

  const lines = invoiceLines(invoice);
  return (
    <div className="mt-1">
      <button type="button" onClick={() => void toggle()} aria-expanded={open} data-testid="partner-invoice-toggle"
        className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-primary hover:bg-surface-container active:bg-surface-container-high">
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">receipt</span>
        {INVOICE_TITLE} bilgisi
      </button>
      {open && (
        <div className="mt-1 rounded-lg bg-surface-container p-2 text-xs" data-testid="partner-invoice">
          {busy && <p role="status" className="text-on-surface-variant">Yükleniyor...</p>}
          {msg && <p role="alert" className="text-error">{msg}</p>}
          {invoice && (
            <>
              <p className="font-semibold text-on-surface">{INVOICE_TITLE}: {INVOICE_KIND_LABEL[invoice.kind]}</p>
              {lines.length > 0 && (
                <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                  {lines.map(l => (<Fragment key={l.label}><dt className="text-on-surface-variant">{l.label}</dt><dd className="break-words text-on-surface">{l.value}</dd></Fragment>))}
                </dl>
              )}
              <p className="mt-1 text-on-surface-variant">
                {invoice.kind === 'COMPANY' ? 'Faturayı bu bilgilerle siz düzenlersiniz.' : 'Müşteri bireysel fatura istedi.'} Waylo fatura düzenlemez.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
