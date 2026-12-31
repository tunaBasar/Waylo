'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { Field, inputClass } from '@/components/panel';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import {
  EMPTY_INVOICE_FORM, INVOICE_FIELD_LABEL, INVOICE_ISSUER_NOTE, INVOICE_KIND_LABEL, INVOICE_LOCKED_NOTE, INVOICE_PERSONAL_NOTE,
  INVOICE_SAVED, INVOICE_SAVE_NEXT, INVOICE_TAX_NUMBER_HINT, INVOICE_TITLE, invoiceErrorField, invoiceFieldMessage,
  invoiceFormFrom, invoiceLines, validateInvoice,
  type InvoiceErrors, type InvoiceField, type InvoiceForm, type InvoiceKind, type InvoiceProfile, type OrderInvoice,
} from '@/lib/invoice';

const FIELDS: InvoiceField[] = ['title', 'taxOffice', 'taxNumber', 'address', 'email'];
const AUTOCOMPLETE: Record<InvoiceField, string> = {
  title: 'organization', taxOffice: 'off', taxNumber: 'off', address: 'street-address', email: 'email',
};

/**
 * DECISIONS-3112-CONTRACT 7.1 "Fatura: Bireysel / Kurumsal" of one order. While the order waits for payment the owner
 * picks the kind and, for Kurumsal, saves the company data on the order (prefilled from the saved profile). After the
 * payment it only shows the stored snapshot. Own component so the order and cart pages need one line.
 */
export function OrderInvoiceBlock({ orderId }: { orderId: string }) {
  const [invoice, setInvoice] = useState<OrderInvoice | null>(null);
  const [kind, setKind] = useState<InvoiceKind>('PERSONAL');
  const [form, setForm] = useState<InvoiceForm>({ ...EMPTY_INVOICE_FORM });
  const [errors, setErrors] = useState<InvoiceErrors>({});
  const [saveNext, setSaveNext] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const profileLoaded = useRef(false);
  const { error, attempt, setError } = useFormError();

  useEffect(() => {
    let alive = true;
    api.get<OrderInvoice>(`/api/orders/${encodeURIComponent(orderId)}/invoice`).then(r => {
      if (!alive || !r.data) return;
      setInvoice(r.data);
      setKind(r.data.kind);
      if (r.data.kind === 'COMPANY') { setForm(invoiceFormFrom(r.data)); setSaved(true); profileLoaded.current = true; }
    }).catch(() => { if (alive) setLoadFailed(true); });
    return () => { alive = false; };
  }, [orderId]);

  const put = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const r = (await api.put<OrderInvoice>(`/api/orders/${encodeURIComponent(orderId)}/invoice`, body)).data;
      setInvoice(r);
      setSaved(true);
      return true;
    } catch (err) {
      const field = err instanceof ApiError ? invoiceErrorField(err.body?.details) : null;
      if (field) setErrors({ [field]: invoiceFieldMessage(field) });
      setError(err instanceof ApiError ? err.message : 'Fatura bilgisi kaydedilemedi. Bağlantınızı kontrol edip tekrar deneyin.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const choose = async (next: InvoiceKind) => {
    if (next === kind || busy) return;
    setKind(next);
    setSaved(false);
    setErrors({});
    setError(null);
    if (next === 'PERSONAL') {
      if (invoice?.kind === 'COMPANY') await put({ kind: 'PERSONAL' });
      return;
    }
    if (!profileLoaded.current) {
      profileLoaded.current = true;
      try {
        const p = (await api.get<InvoiceProfile | null>('/api/orders/invoice-profile')).data;
        if (p) setForm(invoiceFormFrom(p));
      } catch { /* no saved data: the form stays empty */ }
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { values, errors: errs } = validateInvoice(form);
    setErrors(errs);
    if (!values) { setError('Fatura bilgilerini kontrol edin.'); return; }
    await put({ kind: 'COMPANY', ...values, saveForNext: saveNext });
  };

  if (loadFailed) return null;
  if (!invoice) return null;

  if (invoice.locked) {
    const lines = invoiceLines(invoice);
    return (
      <section className="mt-3 rounded-xl bg-surface-container p-3 text-sm" data-testid="order-invoice" aria-label={INVOICE_TITLE}>
        <p className="font-semibold text-on-surface">{INVOICE_TITLE}: {INVOICE_KIND_LABEL[invoice.kind]}</p>
        {lines.length > 0 && (
          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
            {lines.map(l => (<Fragment key={l.label}><dt className="text-on-surface-variant">{l.label}</dt><dd className="break-words text-on-surface">{l.value}</dd></Fragment>))}
          </dl>
        )}
        <p className="mt-1 text-xs text-on-surface-variant">{INVOICE_LOCKED_NOTE} {INVOICE_ISSUER_NOTE}</p>
      </section>
    );
  }

  return (
    <section className="mt-3 space-y-2 rounded-xl bg-surface-container p-3" data-testid="order-invoice" aria-label={INVOICE_TITLE}>
      <fieldset>
        <legend className="text-sm font-semibold text-on-surface">{INVOICE_TITLE}</legend>
        <div className="mt-1 inline-flex rounded-xl border border-outline-variant p-0.5" role="radiogroup">
          {(['PERSONAL', 'COMPANY'] as InvoiceKind[]).map(k => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} disabled={busy} onClick={() => void choose(k)}
              data-testid={`invoice-kind-${k.toLowerCase()}`}
              className={`min-h-11 min-w-24 rounded-[10px] px-4 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60 ${kind === k ? 'bg-primary text-on-primary active:bg-primary/90' : 'text-on-surface hover:bg-surface-container-high active:bg-surface-container-highest'}`}>
              {INVOICE_KIND_LABEL[k]}
            </button>
          ))}
        </div>
      </fieldset>
      {kind === 'PERSONAL' ? (
        <p className="text-xs text-on-surface-variant">{INVOICE_PERSONAL_NOTE}</p>
      ) : (
        <form onSubmit={e => void submit(e)} noValidate className="space-y-2" data-testid="invoice-form">
          {FIELDS.map(f => (
            <Field key={f} label={INVOICE_FIELD_LABEL[f]} error={errors[f]} hint={f === 'taxNumber' ? INVOICE_TAX_NUMBER_HINT : undefined}>
              <input value={form[f]} onChange={e => { setForm({ ...form, [f]: e.target.value }); setSaved(false); }}
                autoComplete={AUTOCOMPLETE[f]} inputMode={f === 'taxNumber' ? 'numeric' : f === 'email' ? 'email' : undefined}
                type={f === 'email' ? 'email' : 'text'} maxLength={f === 'taxNumber' ? 14 : f === 'address' ? 255 : 200}
                data-testid={`invoice-${f}`} className={inputClass} {...fieldErrorProps(`invoice-${f}-error`, errors[f])} />
            </Field>
          ))}
          <label className="flex min-h-11 items-center gap-2 text-sm text-on-surface">
            <input type="checkbox" checked={saveNext} onChange={e => setSaveNext(e.target.checked)} className="h-5 w-5" data-testid="invoice-save-next" />
            {INVOICE_SAVE_NEXT}
          </label>
          <FormError message={error} attempt={attempt} className="text-xs text-error" />
          <button type="submit" disabled={busy} data-testid="invoice-save"
            className="min-h-11 rounded-xl border border-outline px-4 py-2 text-sm font-semibold text-on-surface hover:bg-surface-container-high active:bg-surface-container-highest disabled:opacity-50">
            Fatura bilgisini kaydet
          </button>
          {saved && !error && <p className="text-xs text-on-surface-variant" role="status" data-testid="invoice-saved">{INVOICE_SAVED}</p>}
          {!saved && <p className="text-xs text-on-surface-variant">Kurumsal fatura için bilgileri ödemeden önce kaydedin.</p>}
        </form>
      )}
      <p className="text-xs text-on-surface-variant">{INVOICE_ISSUER_NOTE}</p>
    </section>
  );
}
