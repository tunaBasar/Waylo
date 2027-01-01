'use client';

import { useT } from '@/lib/i18n-context';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api, ApiError } from '@/lib/api';
import { Field, inputClass } from '@/components/partner/ui';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import {
  EMPTY_INVOICE_FORM, INVOICE_FIELD_LABEL, INVOICE_ISSUER_NOTE, INVOICE_TAX_NUMBER_HINT, invoiceFormFrom, validateInvoice,
  type InvoiceErrors, type InvoiceField, type InvoiceForm, type InvoiceProfile,
} from '@/lib/invoice';
import { ACCOUNTING_EMAIL_HINT, COMPANY_PROFILE_INTRO, validAccountingEmail } from '@/lib/company-profile';

const FIELDS: InvoiceField[] = ['title', 'taxOffice', 'taxNumber', 'address', 'email'];

/** COMPANY-CUSTOMERS-CONTRACT 3.4 "Şirket bilgilerim": the saved company invoice data, seen, changed and deleted here. */
export default function CompanyProfilePage() {
  const { t } = useT();
  const formRef = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState<InvoiceForm>({ ...EMPTY_INVOICE_FORM });
  const [accounting, setAccounting] = useState('');
  const [exists, setExists] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [errors, setErrors] = useState<InvoiceErrors & { accountingEmail?: string }>({});
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { error, attempt, setError } = useFormError();

  useEffect(() => {
    api.get<InvoiceProfile | null>('/api/orders/invoice-profile').then(r => {
      if (r.data) { setForm(invoiceFormFrom(r.data)); setAccounting(r.data.accountingEmail ?? r.data.email ?? ''); /* y1: the invoice e-mail typed at payment is offered */ setExists(true); }
      setLoaded(true);
    }).catch(() => { setError(t('Şirket bilgileri yüklenemedi. Sayfayı yenileyin.')); setLoaded(true); });
  }, [t, setError]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const { values, errors: errs } = validateInvoice(form);
    const acc = accounting.trim().toLowerCase();
    const accErr = acc && !validAccountingEmail(acc) ? 'Muhasebe e-posta adresi geçerli değil.' : undefined;
    setErrors({ ...errs, accountingEmail: accErr });
    if (!values || accErr) { setError(t('Formdaki işaretli alanları düzeltin.')); return; }
    setBusy(true); setError(null); setInfo(null);
    try {
      await api.put<InvoiceProfile>('/api/orders/invoice-profile', { ...values, accountingEmail: acc || null });
      setExists(true);
      setInfo(t('Şirket bilgileriniz kaydedildi. Sonraki siparişleriniz Kurumsal fatura ile başlar.'));
    } catch (ex) {
      setError(ex instanceof ApiError ? t(ex.message) : t('Kaydedilemedi. Tekrar deneyin.'));
    } finally { setBusy(false); }
  };

  const remove = async () => {
    setBusy(true); setError(null);
    try {
      await api.del('/api/orders/invoice-profile');
      setForm({ ...EMPTY_INVOICE_FORM }); setAccounting(''); setExists(false); setConfirmDelete(false);
      setInfo(t('Kayıtlı şirket bilgileriniz silindi. Ödenmiş siparişlerin fatura bilgisi değişmez.'));
    } catch (ex) {
      setError(ex instanceof ApiError ? t(ex.message) : t('Silinemedi. Tekrar deneyin.'));
    } finally { setBusy(false); }
  };

  if (!loaded) return <p role="status" className="text-sm text-on-surface-variant">{t('Yükleniyor...')}</p>;
  return (
    <div className="mx-auto max-w-2xl space-y-space-md">
      <Link href="/profile" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline">{t('Profile dön')}</Link>
      <header className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight text-on-surface">{t('Şirket bilgilerim')}</h1>
        <p className="text-sm text-on-surface-variant">{t(COMPANY_PROFILE_INTRO)}</p>
        <p className="text-sm text-on-surface-variant">{t(INVOICE_ISSUER_NOTE)}</p>
      </header>
      <form ref={formRef} onSubmit={e => void save(e)} noValidate className="space-y-3 rounded-xl border border-outline-variant/60 p-4" data-testid="company-profile-form">
        {FIELDS.map(f => (
          <Field key={f} label={t(INVOICE_FIELD_LABEL[f])} hint={f === 'taxNumber' ? t(INVOICE_TAX_NUMBER_HINT) : undefined} error={errors[f] ? t(errors[f] as string) : undefined}>
            <input value={form[f]} onChange={e => setForm(x => ({ ...x, [f]: e.target.value }))} className={inputClass} data-testid={`cp-${f}`}
              inputMode={f === 'taxNumber' ? 'numeric' : f === 'email' ? 'email' : undefined} {...fieldErrorProps(`cp-${f}-error`, errors[f])} />
          </Field>
        ))}
        <Field label={t('Muhasebe e-postası (isteğe bağlı)')} hint={t(ACCOUNTING_EMAIL_HINT)} error={errors.accountingEmail ? t(errors.accountingEmail) : undefined}>
          <input value={accounting} onChange={e => setAccounting(e.target.value)} type="email" className={inputClass} data-testid="cp-accounting"
            {...fieldErrorProps('cp-accounting-error', errors.accountingEmail)} />
        </Field>
        <FormError message={error} attempt={attempt} scope={formRef} />
        {info && <p role="status" className="text-sm text-on-surface">{info}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy} data-testid="cp-save" className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary disabled:opacity-50">{t('Kaydet')}</button>
          {exists && !confirmDelete && (
            <button type="button" onClick={() => setConfirmDelete(true)} className="min-h-11 rounded-xl px-4 text-sm font-semibold text-error hover:bg-error-container">{t('Kayıtlı bilgileri sil')}</button>
          )}
          {confirmDelete && (
            <span className="flex flex-wrap items-center gap-2 text-sm">
              {t('Kayıtlı şirket bilgileriniz silinsin mi?')}
              <button type="button" onClick={() => void remove()} disabled={busy} className="min-h-11 rounded-xl bg-error px-4 font-semibold text-on-error">{t('Evet, sil')}</button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="min-h-11 rounded-xl px-4 font-semibold text-primary">{t('Vazgeç')}</button>
            </span>
          )}
        </div>
      </form>
    </div>
  );
}
