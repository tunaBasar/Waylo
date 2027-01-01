'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n-context';
import { Field, inputClass } from '@/components/panel';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import { setInvoiceGate } from '@/lib/invoice-gate';
import {
  EMPTY_INVOICE_FORM, INVOICE_FIELD_LABEL, INVOICE_ISSUER_NOTE, INVOICE_KIND_LABEL, INVOICE_LOCKED_NOTE, INVOICE_ORGANIZER_NOTE,
  INVOICE_PERSONAL_NOTE, INVOICE_SAVED, INVOICE_SAVE_FAILED, INVOICE_SAVE_NEXT, INVOICE_TAX_NUMBER_HINT, INVOICE_TITLE,
  invoiceErrorField, invoiceFieldMessage, invoiceFormFrom, invoiceLines, invoiceNeedsSave, runInvoiceGate, startKind, validateInvoice,
  type InvoiceErrors, type InvoiceField, type InvoiceForm, type InvoiceKind, type InvoiceProfile, type OrderInvoice,
} from '@/lib/invoice';

const FIELDS: InvoiceField[] = ['title', 'taxOffice', 'taxNumber', 'address', 'email'];
const AUTOCOMPLETE: Record<InvoiceField, string> = {
  title: 'organization', taxOffice: 'off', taxNumber: 'off', address: 'street-address', email: 'email',
};

const errorOf = (e: unknown) => ({
  message: e instanceof ApiError ? e.message : null,
  field: e instanceof ApiError ? invoiceErrorField(e.body?.details) : null,
});

/**
 * DECISIONS-3112-CONTRACT 7.1 "Fatura: Bireysel / Kurumsal" of one order. While the order waits for payment the organizer
 * picks the kind and, for Kurumsal, saves the company data on the order (prefilled from the saved profile). A pay press
 * with unsaved Kurumsal data saves it first (invoice-gate); a problem stops the payment and shows here. After the payment
 * it shows the stored snapshot. Split participants see one line: the organizer enters the invoice for the whole order.
 */
export function OrderInvoiceBlock({ orderId, owner = true, status }: { orderId: string; owner?: boolean; status?: string }) {
  const { t } = useT();
  const [invoice, setInvoice] = useState<OrderInvoice | null>(null);
  const [kind, setKind] = useState<InvoiceKind>('PERSONAL');
  const [form, setForm] = useState<InvoiceForm>({ ...EMPTY_INVOICE_FORM });
  const [errors, setErrors] = useState<InvoiceErrors>({});
  const [saveNext, setSaveNext] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const profileLoaded = useRef(false);
  const rootRef = useRef<HTMLElement>(null);
  const { error, attempt, setError } = useFormError();

  useEffect(() => {
    if (!owner) return;
    let alive = true;
    api.get<OrderInvoice>(`/api/orders/${encodeURIComponent(orderId)}/invoice`).then(r => {
      if (!alive || !r.data) return;
      setInvoice(r.data);
      setKind(r.data.kind);
      if (r.data.kind === 'COMPANY') { setForm(invoiceFormFrom(r.data)); setSaved(true); profileLoaded.current = true; }
      else if (!r.data.locked) void api.get<InvoiceProfile | null>('/api/orders/invoice-profile').then(p => {
        // COMPANY-CUSTOMERS-CONTRACT 3.1: who used Kurumsal last starts with it, filled in from the saved data.
        if (!alive || !p.data || startKind(r.data, p.data) !== 'COMPANY') return;
        profileLoaded.current = true;
        setForm(invoiceFormFrom(p.data));
        setKind('COMPANY');
      }).catch(() => { /* Bireysel stays */ });
    }).catch(() => { if (alive) setLoadFailed(true); });
    return () => { alive = false; };
  }, [orderId, owner, status]); // a payment locks the snapshot: load it again

  const putInvoice = async (body: Record<string, unknown>) => {
    const r = (await api.put<OrderInvoice>(`/api/orders/${encodeURIComponent(orderId)}/invoice`, body)).data;
    setInvoice(r);
    setSaved(true);
  };

  // The payment gate of this order: registered while the order can still be paid.
  const gateState = { kind, storedKind: invoice?.kind ?? null, saved, form, saveNext };
  const pending = !!invoice && !invoice.locked && invoiceNeedsSave(gateState);
  const latest = useRef(gateState);
  useEffect(() => {
    latest.current = gateState;
    if (!invoice || invoice.locked) { setInvoiceGate(orderId, null); return; }
    setInvoiceGate(orderId, {
      pending,
      run: async () => {
        setBusy(true);
        setError(null);
        const out = await runInvoiceGate(latest.current, putInvoice, errorOf);
        setBusy(false);
        if (out.ok) setErrors({});
        if (!out.ok) {
          setErrors(out.errors);
          setError(t(out.message));
          rootRef.current?.scrollIntoView?.({ block: 'center' });
        }
        return out.ok;
      },
    });
  });
  useEffect(() => () => setInvoiceGate(orderId, null), [orderId]);

  const put = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await putInvoice(body);
    } catch (err) {
      const { message, field } = errorOf(err);
      if (field) setErrors({ [field]: invoiceFieldMessage(field) });
      setError(t(message ?? INVOICE_SAVE_FAILED));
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
    if (!values) { setError(t('Fatura bilgilerini kontrol edin.')); return; }
    await put({ kind: 'COMPANY', ...values, saveForNext: saveNext });
  };

  if (!owner) {
    return <p className="mt-3 text-xs text-on-surface-variant" data-testid="order-invoice-organizer">{t(INVOICE_ORGANIZER_NOTE)}</p>;
  }
  if (loadFailed || !invoice) return null;

  if (invoice.locked) {
    const lines = invoiceLines(invoice);
    return (
      <section className="mt-3 rounded-xl bg-surface-container p-3 text-sm" data-testid="order-invoice" aria-label={t(INVOICE_TITLE)}>
        <p className="font-semibold text-on-surface">{t(INVOICE_TITLE)}: {t(INVOICE_KIND_LABEL[invoice.kind])}</p>
        {lines.length > 0 && (
          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
            {lines.map(l => (<Fragment key={l.label}><dt className="text-on-surface-variant">{t(l.label)}</dt><dd className="break-words text-on-surface">{l.value}</dd></Fragment>))}
          </dl>
        )}
        <p className="mt-1 text-xs text-on-surface-variant">{t(INVOICE_LOCKED_NOTE)} {t(INVOICE_ISSUER_NOTE)}</p>
      </section>
    );
  }

  return (
    <section ref={rootRef} className="mt-3 space-y-2 rounded-xl bg-surface-container p-3" data-testid="order-invoice" aria-label={t(INVOICE_TITLE)}>
      <fieldset>
        <legend className="text-sm font-semibold text-on-surface">{t(INVOICE_TITLE)}</legend>
        <div className="mt-1 inline-flex rounded-xl border border-outline-variant p-0.5" role="radiogroup">
          {(['PERSONAL', 'COMPANY'] as InvoiceKind[]).map(k => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} disabled={busy} onClick={() => void choose(k)}
              data-testid={`invoice-kind-${k.toLowerCase()}`}
              className={`min-h-11 min-w-24 rounded-[10px] px-4 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60 ${kind === k ? 'bg-primary text-on-primary active:bg-primary/90' : 'text-on-surface hover:bg-surface-container-high active:bg-surface-container-highest'}`}>
              {t(INVOICE_KIND_LABEL[k])}
            </button>
          ))}
        </div>
      </fieldset>
      {kind === 'PERSONAL' ? (
        <p className="text-xs text-on-surface-variant">{t(INVOICE_PERSONAL_NOTE)}</p>
      ) : (
        <form onSubmit={e => void submit(e)} noValidate className="space-y-2" data-testid="invoice-form">
          {FIELDS.map(f => (
            <Field key={f} label={t(INVOICE_FIELD_LABEL[f])} error={errors[f] ? t(errors[f] as string) : undefined}
              hint={f === 'taxNumber' ? t(INVOICE_TAX_NUMBER_HINT) : undefined}>
              <input value={form[f]} onChange={e => { setForm({ ...form, [f]: e.target.value }); setSaved(false); setErrors(x => ({ ...x, [f]: undefined })); }}
                autoComplete={AUTOCOMPLETE[f]} inputMode={f === 'taxNumber' ? 'numeric' : f === 'email' ? 'email' : undefined}
                type={f === 'email' ? 'email' : 'text'} maxLength={f === 'taxNumber' ? 14 : f === 'address' ? 255 : 200}
                data-testid={`invoice-${f}`} className={inputClass} {...fieldErrorProps(`invoice-${f}-error`, errors[f])} />
            </Field>
          ))}
          <label className="flex min-h-11 items-center gap-2 text-sm text-on-surface">
            <input type="checkbox" checked={saveNext} onChange={e => setSaveNext(e.target.checked)} className="h-5 w-5" data-testid="invoice-save-next" />
            {t(INVOICE_SAVE_NEXT)}
          </label>
          <button type="submit" disabled={busy} data-testid="invoice-save"
            className="min-h-11 rounded-xl border border-outline px-4 py-2 text-sm font-semibold text-on-surface hover:bg-surface-container-high active:bg-surface-container-highest disabled:opacity-50">
            {t('Fatura bilgisini kaydet')}
          </button>
          {saved && !error && <p className="text-xs text-on-surface-variant" role="status" data-testid="invoice-saved">{t(INVOICE_SAVED)}</p>}
          {!saved && <p className="text-xs text-on-surface-variant">{t('Ödeme düğmesi kaydedilmemiş fatura bilgisini önce kaydeder.')}</p>}
        </form>
      )}
      <FormError message={error} attempt={attempt} className="text-xs text-error" />
      <p className="text-xs text-on-surface-variant">{t(INVOICE_ISSUER_NOTE)}</p>
    </section>
  );
}
