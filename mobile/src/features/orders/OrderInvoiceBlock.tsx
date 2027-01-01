import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { api, ApiError } from '@/api';
import { Button, Card, ErrorBanner, Field, FieldError, Muted } from '@/components/ui';
import { subHeading } from '@/components/a11y';
import { space } from '@/theme/tokens';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { setInvoiceGate, useInvoicePending } from './invoiceGate';
import {
  EMPTY_INVOICE_FORM, INVOICE_FIELD_LABEL, INVOICE_ISSUER_NOTE, INVOICE_KIND_LABEL, INVOICE_LOCKED_NOTE, INVOICE_ORGANIZER_NOTE,
  INVOICE_PERSONAL_NOTE, INVOICE_SAVED, INVOICE_SAVE_AND_PAY, INVOICE_SAVE_FAILED, INVOICE_SAVE_NEXT, INVOICE_TAX_NUMBER_HINT,
  INVOICE_TITLE, invoiceErrorField, invoiceFieldMessage, invoiceFormFrom, invoiceLines, invoiceNeedsSave, runInvoiceGate,
  startKind, validateInvoice,
  type InvoiceErrors, type InvoiceField, type InvoiceForm, type InvoiceKind, type InvoiceProfile, type OrderInvoice,
} from './invoice';

const e = encodeURIComponent;
const FIELDS: InvoiceField[] = ['title', 'taxOffice', 'taxNumber', 'address', 'email'];

export const invoiceApi = {
  get: (orderId: string) => api.get<OrderInvoice>(`/api/orders/${e(orderId)}/invoice`),
  put: (orderId: string, body: Record<string, unknown>) => api.put<OrderInvoice>(`/api/orders/${e(orderId)}/invoice`, body),
  profile: () => api.get<InvoiceProfile | null>('/api/orders/invoice-profile'),
};

const errorOf = (err: unknown) => ({
  message: err instanceof ApiError ? err.message : null,
  field: err instanceof ApiError ? invoiceErrorField(err.details) : null,
});

/** Twin of the web InvoicePayLabel: a pay button says that the press saves the unsaved Kurumsal invoice first. */
export function useInvoicePayTitle(orderId: string, title: string, suffix = ''): string {
  const { t } = useT();
  return useInvoicePending(orderId) ? `${t(INVOICE_SAVE_AND_PAY)}${suffix}` : title;
}

/**
 * DECISIONS-3112-CONTRACT 7.1 "Fatura: Bireysel / Kurumsal" of one order (twin of the web OrderInvoiceBlock). A pay press
 * with unsaved Kurumsal data saves it first (invoiceGate); a problem stops the payment and shows here. After the payment it
 * shows the snapshot. Split participants see one line: the organizer enters the invoice for the whole order.
 */
export function OrderInvoiceBlock({ orderId, owner = true, status }: { orderId: string; owner?: boolean; status?: string }) {
  const s = useStyles(makeStyles);
  const { color } = useTheme();
  const { t } = useT();
  const [invoice, setInvoice] = useState<OrderInvoice | null>(null);
  const [kind, setKind] = useState<InvoiceKind>('PERSONAL');
  const [form, setForm] = useState<InvoiceForm>({ ...EMPTY_INVOICE_FORM });
  const [errors, setErrors] = useState<InvoiceErrors>({});
  const [saveNext, setSaveNext] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const profileLoaded = useRef(false);

  useEffect(() => {
    if (!owner) return;
    let alive = true;
    invoiceApi.get(orderId).then((r) => {
      if (!alive || !r) return;
      setInvoice(r);
      setKind(r.kind);
      if (r.kind === 'COMPANY') { setForm(invoiceFormFrom(r)); setSaved(true); profileLoaded.current = true; }
      else if (!r.locked) void invoiceApi.profile().then((p) => {
        // COMPANY-CUSTOMERS-CONTRACT 3.1: who used Kurumsal last starts with it, filled in from the saved data.
        if (!alive || !p || startKind(r, p) !== 'COMPANY') return;
        profileLoaded.current = true;
        setForm(invoiceFormFrom(p));
        setKind('COMPANY');
      }).catch(() => { /* Bireysel stays */ });
    }).catch(() => { /* the block stays hidden */ });
    return () => { alive = false; };
  }, [orderId, owner, status]); // a payment locks the snapshot: load it again

  const putInvoice = async (body: Record<string, unknown>) => {
    setInvoice(await invoiceApi.put(orderId, body));
    setSaved(true);
  };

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
        setMsg(null);
        const out = await runInvoiceGate(latest.current, putInvoice, errorOf);
        setBusy(false);
        if (out.ok) setErrors({});
        if (!out.ok) { setErrors(out.errors); setMsg(t(out.message)); }
        return out.ok;
      },
    });
  });
  useEffect(() => () => setInvoiceGate(orderId, null), [orderId]);

  const put = async (body: Record<string, unknown>) => {
    setBusy(true);
    setMsg(null);
    try {
      await putInvoice(body);
    } catch (err) {
      const { message, field } = errorOf(err);
      if (field) setErrors({ [field]: invoiceFieldMessage(field) });
      setMsg(t(message ?? INVOICE_SAVE_FAILED));
    } finally {
      setBusy(false);
    }
  };

  const choose = async (next: InvoiceKind) => {
    if (next === kind || busy) return;
    setKind(next);
    setSaved(false);
    setErrors({});
    setMsg(null);
    if (next === 'PERSONAL') {
      if (invoice?.kind === 'COMPANY') await put({ kind: 'PERSONAL' });
      return;
    }
    if (!profileLoaded.current) {
      profileLoaded.current = true;
      try {
        const p = await invoiceApi.profile();
        if (p) setForm(invoiceFormFrom(p));
      } catch { /* no saved data */ }
    }
  };

  const submit = async () => {
    const { values, errors: errs } = validateInvoice(form);
    setErrors(errs);
    if (!values) { setMsg(t('Fatura bilgilerini kontrol edin.')); return; }
    await put({ kind: 'COMPANY', ...values, saveForNext: saveNext });
  };

  if (!owner) return <Muted>{t(INVOICE_ORGANIZER_NOTE)}</Muted>;
  if (!invoice) return null;

  if (invoice.locked) {
    const lines = invoiceLines(invoice);
    return (
      <Card>
        <Text style={s.title} {...subHeading}>{`${t(INVOICE_TITLE)}: ${t(INVOICE_KIND_LABEL[invoice.kind])}`}</Text>
        {lines.map((l) => <Text key={l.label} style={s.line}>{`${t(l.label)}: ${l.value}`}</Text>)}
        <Muted>{`${t(INVOICE_LOCKED_NOTE)} ${t(INVOICE_ISSUER_NOTE)}`}</Muted>
      </Card>
    );
  }

  return (
    <Card>
      <Text style={s.title} {...subHeading}>{t(INVOICE_TITLE)}</Text>
      <View style={s.segment} accessibilityRole="radiogroup">
        {(['PERSONAL', 'COMPANY'] as InvoiceKind[]).map((k) => {
          const on = kind === k;
          return (
            <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: busy }} disabled={busy}
              onPress={() => void choose(k)} testID={`invoice-kind-${k.toLowerCase()}`}
              style={({ pressed }) => [s.segBtn, on && { backgroundColor: color.primary }, pressed && { opacity: 0.8 }]}>
              <Text style={[s.segText, on && { color: color.onPrimary }]}>{t(INVOICE_KIND_LABEL[k])}</Text>
            </Pressable>
          );
        })}
      </View>
      {kind === 'PERSONAL' ? <Muted>{t(INVOICE_PERSONAL_NOTE)}</Muted> : (
        <View style={{ gap: space.sm }}>
          {FIELDS.map((f) => (
            <View key={f} style={{ gap: space.xs }}>
              <Field label={t(INVOICE_FIELD_LABEL[f])} value={form[f]} testID={`invoice-${f}`}
                onChangeText={(v) => { setForm({ ...form, [f]: v }); setSaved(false); setErrors((x) => ({ ...x, [f]: undefined })); }}
                keyboardType={f === 'taxNumber' ? 'number-pad' : f === 'email' ? 'email-address' : 'default'}
                autoCapitalize={f === 'email' || f === 'taxNumber' ? 'none' : 'sentences'}
                maxLength={f === 'taxNumber' ? 14 : f === 'address' ? 255 : 200} />
              {f === 'taxNumber' && !errors.taxNumber ? <Muted>{t(INVOICE_TAX_NUMBER_HINT)}</Muted> : null}
              <FieldError message={errors[f] ? t(errors[f] as string) : null} />
            </View>
          ))}
          <View style={s.switchRow}>
            <Switch value={saveNext} onValueChange={setSaveNext} accessibilityLabel={t(INVOICE_SAVE_NEXT)} testID="invoice-save-next" />
            <Text style={s.line}>{t(INVOICE_SAVE_NEXT)}</Text>
          </View>
          <Button kind="secondary" title={t('Fatura bilgisini kaydet')} disabled={busy} loading={busy} onPress={submit} />
          <Muted>{saved && !msg ? t(INVOICE_SAVED) : t('Ödeme düğmesi kaydedilmemiş fatura bilgisini önce kaydeder.')}</Muted>
        </View>
      )}
      <ErrorBanner message={msg} />
      <Muted>{t(INVOICE_ISSUER_NOTE)}</Muted>
    </Card>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  title: { ...type.titleMd, color: color.onSurface },
  line: { ...type.bodyMd, color: color.onSurface, flexShrink: 1 },
  segment: { flexDirection: 'row', borderWidth: 1, borderColor: color.outlineVariant, borderRadius: radius.md, padding: 2, alignSelf: 'flex-start' },
  segBtn: { minHeight: 44, minWidth: 96, paddingHorizontal: space.md, justifyContent: 'center', alignItems: 'center', borderRadius: radius.md },
  segText: { ...type.labelLg, color: color.onSurface },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
});
