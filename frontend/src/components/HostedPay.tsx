'use client';

import { useRef, useState } from 'react';
import { useT } from '@/lib/i18n-context';
import { usePageShown } from '@/lib/use-page-shown';
import { ApiError } from '@/lib/api';
import { ensureInvoiceSaved } from '@/lib/invoice-gate';
import { InvoicePayLabel } from '@/components/InvoicePayLabel';
import { Field, inputClass } from '@/components/partner/ui';
import {
  BILLING_TITLE, HOSTED_PAY_BUTTON, HOSTED_PAY_NOTE, hostedErrorText, hostedPayApi, isBillingRequired, missingBillingFields,
  validateBilling, type BillingErrors, type BillingField,
} from '@/lib/hosted-pay';
import { LiraPaymentNote } from '@/components/i18n/ForeignPrice';

/**
 * HOSTED_PAGE payment (IYZICO-CONTRACT 3.6): "Güvenli ödemeye geç" starts a checkout session for an intent and sends
 * the browser to the payment page. A 422 BILLING_INFO_REQUIRED asks for the billing info once, saves it and retries.
 * `createIntent` returns the intent id; it is called once and the same intent is reused for the retry.
 */
export function HostedPay({ createIntent, disabled, className = 'mt-3 space-y-2', onBusy, invoiceOrderId, guard }: {
  createIntent: () => Promise<string>;
  disabled?: boolean;
  /** Checked on every press: false stops the payment (the caller says what is missing, e.g. the documents box). */
  guard?: () => boolean;
  className?: string;
  onBusy?: (busy: boolean) => void;
  /** DECISIONS-3112 7.1: the order whose unsaved Kurumsal invoice is saved before the payment starts. */
  invoiceOrderId?: string;
}) {
  const { t } = useT();
  const [busy, setBusyState] = useState(false);
  const inFlight = useRef(false);
  const intentId = useRef<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [asked, setAsked] = useState<BillingField[] | null>(null);
  const [form, setForm] = useState({ phone: '', address: '', city: '' });
  const [errors, setErrors] = useState<BillingErrors>({});

  const setBusy = (v: boolean) => { setBusyState(v); onBusy?.(v); };
  // Back from the payment page out of the back-forward cache: the button is free again.
  usePageShown(() => { if (inFlight.current) { inFlight.current = false; setBusy(false); } });

  const checkout = async (beforeCheckout?: () => Promise<void>) => {
    if (inFlight.current) return;
    if (guard && !guard()) return;
    inFlight.current = true;
    setBusy(true);
    setMsg(null);
    if (invoiceOrderId && !(await ensureInvoiceSaved(invoiceOrderId))) { inFlight.current = false; setBusy(false); return; }
    try {
      if (beforeCheckout) await beforeCheckout();
      if (!intentId.current) intentId.current = await createIntent();
      const session = (await hostedPayApi.checkout(intentId.current)).data;
      window.location.assign(session.paymentPageUrl);
      return; // the page is leaving, keep the button locked (usePageShown frees it on the way back)
    } catch (err) {
      if (err instanceof ApiError && isBillingRequired(err)) {
        setAsked(missingBillingFields(err));
        setMsg(t(hostedErrorText(err)));
      } else {
        setMsg(err instanceof ApiError ? t(hostedErrorText(err)) : t('Ödeme başlatılamadı. Bağlantınızı kontrol edip tekrar deneyin.'));
      }
    }
    inFlight.current = false;
    setBusy(false);
  };

  const submitBilling = () => {
    const fields = asked ?? [];
    const { values, errors: errs } = validateBilling(form, fields);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    void checkout(async () => {
      await hostedPayApi.saveBilling({ phone: values.phone ?? '', address: values.address ?? '', city: values.city ?? '' });
      setAsked(null);
    });
  };

  return (
    <div className={className} data-testid="hosted-pay">
      {asked ? (
        <form onSubmit={e => { e.preventDefault(); submitBilling(); }} className="space-y-2 rounded-xl bg-surface-container p-3" data-testid="billing-form">
          <p className="text-sm font-semibold text-on-surface">{t(BILLING_TITLE)}</p>
          {asked.includes('phone') && (
            <Field label={t('Cep telefonu')} error={errors.phone ? t(errors.phone) : undefined} hint={t('Örnek: 5xx xxx xx xx')}>
              <input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} inputMode="tel" autoComplete="tel"
                data-testid="billing-phone" className={inputClass} />
            </Field>
          )}
          {asked.includes('address') && (
            <Field label={t('Adres')} error={errors.address ? t(errors.address) : undefined}>
              <input value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} autoComplete="street-address"
                data-testid="billing-address" className={inputClass} />
            </Field>
          )}
          {asked.includes('city') && (
            <Field label={t('İl')} error={errors.city ? t(errors.city) : undefined}>
              <input value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} autoComplete="address-level1"
                data-testid="billing-city" className={inputClass} />
            </Field>
          )}
          <button type="submit" disabled={busy || disabled} data-testid="billing-save"
            className="min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary disabled:opacity-50">{t('Kaydet ve ödemeye geç')}</button>
        </form>
      ) : (
        <button type="button" disabled={busy || disabled} onClick={() => void checkout()} data-testid="hosted-pay-button"
          className="min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary disabled:opacity-50">{invoiceOrderId ? <InvoicePayLabel orderId={invoiceOrderId}>{t(HOSTED_PAY_BUTTON)}</InvoicePayLabel> : t(HOSTED_PAY_BUTTON)}</button>
      )}
      <p className="text-xs text-on-surface-variant">{t(HOSTED_PAY_NOTE)}</p>
      <LiraPaymentNote className="mt-1" />
      {msg && <p className="text-xs text-error" role="alert" data-testid="hosted-pay-error">{msg}</p>}
    </div>
  );
}
