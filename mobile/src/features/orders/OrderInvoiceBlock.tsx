import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { api, ApiError } from '@/api';
import { Button, Card, ErrorBanner, Field, FieldError, Muted } from '@/components/ui';
import { subHeading } from '@/components/a11y';
import { space } from '@/theme/tokens';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import {
  EMPTY_INVOICE_FORM, INVOICE_FIELD_LABEL, INVOICE_ISSUER_NOTE, INVOICE_KIND_LABEL, INVOICE_LOCKED_NOTE, INVOICE_PERSONAL_NOTE,
  INVOICE_SAVED, INVOICE_SAVE_NEXT, INVOICE_TAX_NUMBER_HINT, INVOICE_TITLE, invoiceErrorField, invoiceFieldMessage,
  invoiceFormFrom, invoiceLines, validateInvoice,
  type InvoiceErrors, type InvoiceField, type InvoiceForm, type InvoiceKind, type InvoiceProfile, type OrderInvoice,
} from './invoice';

const e = encodeURIComponent;
const FIELDS: InvoiceField[] = ['title', 'taxOffice', 'taxNumber', 'address', 'email'];

export const invoiceApi = {
  get: (orderId: string) => api.get<OrderInvoice>(`/api/orders/${e(orderId)}/invoice`),
  put: (orderId: string, body: Record<string, unknown>) => api.put<OrderInvoice>(`/api/orders/${e(orderId)}/invoice`, body),
  profile: () => api.get<InvoiceProfile | null>('/api/orders/invoice-profile'),
};

/**
 * DECISIONS-3112-CONTRACT 7.1 "Fatura: Bireysel / Kurumsal" of one order (twin of the web OrderInvoiceBlock). While the
 * order waits for payment the owner picks the kind and saves the company data; after the payment it shows the snapshot.
 */
export function OrderInvoiceBlock({ orderId }: { orderId: string }) {
  const s = useStyles(makeStyles);
  const { color } = useTheme();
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
    let alive = true;
    invoiceApi.get(orderId).then((r) => {
      if (!alive || !r) return;
      setInvoice(r);
      setKind(r.kind);
      if (r.kind === 'COMPANY') { setForm(invoiceFormFrom(r)); setSaved(true); profileLoaded.current = true; }
    }).catch(() => { /* the block stays hidden */ });
    return () => { alive = false; };
  }, [orderId]);

  const put = async (body: Record<string, unknown>) => {
    setBusy(true);
    setMsg(null);
    try {
      setInvoice(await invoiceApi.put(orderId, body));
      setSaved(true);
    } catch (err) {
      const field = err instanceof ApiError ? invoiceErrorField(err.details) : null;
      if (field) setErrors({ [field]: invoiceFieldMessage(field) });
      setMsg(err instanceof ApiError ? err.message : 'Fatura bilgisi kaydedilemedi. Bağlantınızı kontrol edip tekrar deneyin.');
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
    if (!values) { setMsg('Fatura bilgilerini kontrol edin.'); return; }
    await put({ kind: 'COMPANY', ...values, saveForNext: saveNext });
  };

  if (!invoice) return null;

  if (invoice.locked) {
    const lines = invoiceLines(invoice);
    return (
      <Card>
        <Text style={s.title} {...subHeading}>{`${INVOICE_TITLE}: ${INVOICE_KIND_LABEL[invoice.kind]}`}</Text>
        {lines.map((l) => <Text key={l.label} style={s.line}>{`${l.label}: ${l.value}`}</Text>)}
        <Muted>{`${INVOICE_LOCKED_NOTE} ${INVOICE_ISSUER_NOTE}`}</Muted>
      </Card>
    );
  }

  return (
    <Card>
      <Text style={s.title} {...subHeading}>{INVOICE_TITLE}</Text>
      <View style={s.segment} accessibilityRole="radiogroup">
        {(['PERSONAL', 'COMPANY'] as InvoiceKind[]).map((k) => {
          const on = kind === k;
          return (
            <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: busy }} disabled={busy}
              onPress={() => void choose(k)} testID={`invoice-kind-${k.toLowerCase()}`}
              style={({ pressed }) => [s.segBtn, on && { backgroundColor: color.primary }, pressed && { opacity: 0.8 }]}>
              <Text style={[s.segText, on && { color: color.onPrimary }]}>{INVOICE_KIND_LABEL[k]}</Text>
            </Pressable>
          );
        })}
      </View>
      {kind === 'PERSONAL' ? <Muted>{INVOICE_PERSONAL_NOTE}</Muted> : (
        <View style={{ gap: space.sm }}>
          {FIELDS.map((f) => (
            <View key={f} style={{ gap: space.xs }}>
              <Field label={INVOICE_FIELD_LABEL[f]} value={form[f]} testID={`invoice-${f}`}
                onChangeText={(v) => { setForm({ ...form, [f]: v }); setSaved(false); }}
                keyboardType={f === 'taxNumber' ? 'number-pad' : f === 'email' ? 'email-address' : 'default'}
                autoCapitalize={f === 'email' || f === 'taxNumber' ? 'none' : 'sentences'}
                maxLength={f === 'taxNumber' ? 14 : f === 'address' ? 255 : 200} />
              {f === 'taxNumber' && !errors.taxNumber ? <Muted>{INVOICE_TAX_NUMBER_HINT}</Muted> : null}
              <FieldError message={errors[f]} />
            </View>
          ))}
          <View style={s.switchRow}>
            <Switch value={saveNext} onValueChange={setSaveNext} accessibilityLabel={INVOICE_SAVE_NEXT} testID="invoice-save-next" />
            <Text style={s.line}>{INVOICE_SAVE_NEXT}</Text>
          </View>
          <ErrorBanner message={msg} />
          <Button kind="secondary" title="Fatura bilgisini kaydet" disabled={busy} loading={busy} onPress={submit} />
          <Muted>{saved && !msg ? INVOICE_SAVED : 'Kurumsal fatura için bilgileri ödemeden önce kaydedin.'}</Muted>
        </View>
      )}
      <Muted>{INVOICE_ISSUER_NOTE}</Muted>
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
