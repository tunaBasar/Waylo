import { useT } from '@/i18n/LanguageContext';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/api';
import { Button, ErrorBanner, Field, FieldError, Muted } from '@/components/ui';
import { Section, StackScreen, SuccessNote } from '@/features/account/AccountUi';
import {
  EMPTY_INVOICE_FORM, INVOICE_FIELD_LABEL, INVOICE_ISSUER_NOTE, INVOICE_TAX_NUMBER_HINT, invoiceFormFrom, validateInvoice,
  type InvoiceErrors, type InvoiceField, type InvoiceForm, type InvoiceProfile,
} from '@/features/orders/invoice';
import { ACCOUNTING_EMAIL_HINT, COMPANY_PROFILE_INTRO, companyProfilePaths, validAccountingEmail } from '@/features/orders/company-profile';

const FIELDS: InvoiceField[] = ['title', 'taxOffice', 'taxNumber', 'address', 'email'];

/** COMPANY-CUSTOMERS-CONTRACT 3.4 app twin of /profile/sirket: see, change and delete the saved company invoice data. */
export default function CompanyProfileScreen() {
  const { t } = useT();
  const [form, setForm] = useState<InvoiceForm>({ ...EMPTY_INVOICE_FORM });
  const [accounting, setAccounting] = useState('');
  const [exists, setExists] = useState(false);
  const [errors, setErrors] = useState<InvoiceErrors & { accountingEmail?: string }>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [askDelete, setAskDelete] = useState(false);

  useEffect(() => {
    api.get<InvoiceProfile | null>(companyProfilePaths.profile).then((p) => {
      if (p) { setForm(invoiceFormFrom(p)); setAccounting(p.accountingEmail ?? p.email ?? ''); /* y1: the invoice e-mail typed at payment is offered */ setExists(true); }
    }).catch(() => setMsg(t('Şirket bilgileri yüklenemedi. Sayfayı yenileyin.')));
  }, [t]);

  async function save() {
    const { values, errors: errs } = validateInvoice(form);
    const acc = accounting.trim().toLowerCase();
    const accErr = acc && !validAccountingEmail(acc) ? 'Muhasebe e-posta adresi geçerli değil.' : undefined;
    setErrors({ ...errs, accountingEmail: accErr });
    if (!values || accErr) { setMsg(t('Formdaki işaretli alanları düzeltin.')); return; }
    setBusy(true); setMsg(null); setDone(null);
    try {
      await api.put<InvoiceProfile>(companyProfilePaths.profile, { ...values, accountingEmail: acc || null });
      setExists(true);
      setDone(t('Şirket bilgileriniz kaydedildi. Sonraki siparişleriniz Kurumsal fatura ile başlar.'));
    } catch (e) { setMsg(e instanceof ApiError ? t(e.message) : t('Kaydedilemedi. Tekrar deneyin.')); }
    finally { setBusy(false); }
  }

  async function remove() {
    setBusy(true); setMsg(null);
    try {
      await api.del(companyProfilePaths.profile);
      setForm({ ...EMPTY_INVOICE_FORM }); setAccounting(''); setExists(false); setAskDelete(false);
      setDone(t('Kayıtlı şirket bilgileriniz silindi. Ödenmiş siparişlerin fatura bilgisi değişmez.'));
    } catch (e) { setMsg(e instanceof ApiError ? t(e.message) : t('Silinemedi. Tekrar deneyin.')); }
    finally { setBusy(false); }
  }

  return (
    <StackScreen title={t('Şirket bilgilerim')} subtitle={t(COMPANY_PROFILE_INTRO)}>
      <Muted>{t(INVOICE_ISSUER_NOTE)}</Muted>
      <Section>
        {FIELDS.map((f) => (
          <Field key={f} label={t(INVOICE_FIELD_LABEL[f])} value={form[f]} onChangeText={(v) => setForm((x) => ({ ...x, [f]: v }))}
            keyboardType={f === 'taxNumber' ? 'number-pad' : f === 'email' ? 'email-address' : 'default'} autoCapitalize={f === 'email' ? 'none' : 'sentences'} />
        )).flatMap((el, i) => [el, <FieldError key={`e${i}`} message={errors[FIELDS[i]] ? t(errors[FIELDS[i]] as string) : null} />])}
        <Muted>{t(INVOICE_TAX_NUMBER_HINT)}</Muted>
        <Field label={t('Muhasebe e-postası (isteğe bağlı)')} value={accounting} onChangeText={setAccounting} keyboardType="email-address" autoCapitalize="none" />
        <Muted>{t(ACCOUNTING_EMAIL_HINT)}</Muted>
        <FieldError message={errors.accountingEmail ? t(errors.accountingEmail) : null} />
        <ErrorBanner message={msg} />
        {done ? <SuccessNote text={done} /> : null}
        <Button title={t('Kaydet')} disabled={busy} onPress={save} />
        {exists && !askDelete ? <Button kind="secondary" title={t('Kayıtlı bilgileri sil')} onPress={() => setAskDelete(true)} /> : null}
        {askDelete ? (
          <>
            <Muted>{t('Kayıtlı şirket bilgileriniz silinsin mi?')}</Muted>
            <Button kind="danger" title={t('Evet, sil')} disabled={busy} onPress={remove} />
            <Button kind="secondary" title={t('Vazgeç')} onPress={() => setAskDelete(false)} />
          </>
        ) : null}
      </Section>
    </StackScreen>
  );
}
