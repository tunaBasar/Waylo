import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { ApiError } from '@/api';
import { Button, ErrorBanner, Field, Muted } from '@/components/ui';
import { LiraPaymentNote } from '@/i18n/ForeignPrice';
import { space } from '@/theme/tokens';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import type { Theme } from '@/theme/theme';
import { ordersApi } from './api';
import { useInvoicePayTitle } from './OrderInvoiceBlock';
import { ensureInvoiceSaved } from './invoiceGate';
import {
  BILLING_TITLE, HOSTED_PAY_BUTTON, HOSTED_PAY_NOTE, MAX_RESULT_POLLS, RESULT_POLL_MS, RETURN_PATH, hostedApi, hostedErrorText,
  isBillingRequired, leftEarly, missingBillingFields, resultKind, resultText, snapshotOf, statusPath, validateBilling,
  type BillingErrors, type BillingField, type ResultKind,
} from './hosted';

/** Polls the intent (when the return carries one, a split share has no order level intent) or the order's payment until the payment has a final state. */
export function usePaymentResult(orderId: string, enabled: boolean, onFinal?: () => void, intentId?: string | null) {
  const path = statusPath(intentId, orderId);
  const [state, setState] = useState<{ kind: ResultKind; failureMessage: string | null }>({ kind: 'pending', failureMessage: null });
  const final = useRef(onFinal);
  useEffect(() => { final.current = onFinal; });
  useEffect(() => {
    if (!enabled || !path) return;
    let alive = true;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      tries += 1;
      let kind: ResultKind = 'pending';
      try {
        const snap = snapshotOf(await hostedApi.status(path));
        kind = resultKind(snap);
        if (!alive) return;
        setState({ kind, failureMessage: snap.failureMessage ?? null });
      } catch { if (!alive) return; }
      if (kind !== 'pending') { final.current?.(); return; }
      if (tries >= MAX_RESULT_POLLS) { setState({ kind: 'processing', failureMessage: null }); final.current?.(); return; }
      timer = setTimeout(() => void poll(), RESULT_POLL_MS);
    };
    void poll();
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, [path, enabled]);
  return state;
}

/**
 * HOSTED_PAGE payment (IYZICO-CONTRACT 3.6): "Güvenli ödemeye geç" opens iyzico's page in the system browser session and
 * returns on Linking.createURL('odeme/sonuc'); the screen then re-reads the order and shows the payment result.
 */
export function HostedPay({ orderId, createIntent, onDone, disabled, guard }: {
  orderId: string; createIntent: () => Promise<string>; onDone: () => void; disabled?: boolean;
  /** Checked on every press: false stops the payment (the caller says what is missing, e.g. the documents box). */
  guard?: () => boolean;
}) {
  const s = useStyles(makeStyles);
  const { color, type } = useTheme();
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const intentId = useRef<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [asked, setAsked] = useState<BillingField[] | null>(null);
  const [form, setForm] = useState({ phone: '', address: '', city: '' });
  const [errors, setErrors] = useState<BillingErrors>({});
  const [returned, setReturned] = useState(false);
  const [paidIntent, setPaidIntent] = useState<string | null>(null);
  const result = usePaymentResult(orderId, returned, onDone, paidIntent);
  const payTitle = useInvoicePayTitle(orderId, t(HOSTED_PAY_BUTTON)); // DECISIONS-3112 7.1

  async function checkout(before?: () => Promise<void>) {
    if (busy) return;
    if (guard && !guard()) return;
    if (!before && !(await ensureInvoiceSaved(orderId))) return; // DECISIONS-3112 7.1
    setBusy(true); setMsg(null);
    try {
      if (before) await before();
      if (!intentId.current) intentId.current = await createIntent();
      const session = await hostedApi.checkout(intentId.current, Linking.createURL(RETURN_PATH));
      const res = await WebBrowser.openAuthSessionAsync(session.paymentPageUrl, Linking.createURL(RETURN_PATH));
      setPaidIntent(intentId.current);
      setReturned(true);
      if (leftEarly(res.type)) onDone();
    } catch (e) {
      if (e instanceof ApiError && isBillingRequired(e)) { setAsked(missingBillingFields(e)); setMsg(t(hostedErrorText(e))); }
      else setMsg(e instanceof ApiError ? t(hostedErrorText(e)) : t('Ödeme başlatılamadı. Bağlantınızı kontrol edip tekrar deneyin.'));
    } finally { setBusy(false); }
  }

  function submitBilling() {
    const { values, errors: errs } = validateBilling(form, asked ?? []);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    void checkout(async () => {
      await hostedApi.saveBilling({ phone: values.phone ?? '', address: values.address ?? '', city: values.city ?? '' });
      setAsked(null);
    });
  }

  return (
    <View style={s.root}>
      {returned ? (
        <Text {...subHeading} accessibilityLiveRegion="polite"
          style={[type.titleMd, { color: result.kind === 'failed' || result.kind === 'expired' ? color.error : color.onSurface }]}>
          {resultText(result.kind, result.failureMessage, t)}
        </Text>
      ) : null}
      {asked ? (
        <View style={s.root}>
          <Text style={[type.titleMd, { color: color.onSurface }]}>{t(BILLING_TITLE)}</Text>
          {asked.includes('phone') ? <><Field label={t('Cep telefonu')} value={form.phone} keyboardType="phone-pad" onChangeText={(v) => setForm({ ...form, phone: v })} />{errors.phone ? <Muted>{t(errors.phone)}</Muted> : null}</> : null}
          {asked.includes('address') ? <><Field label={t('Adres')} value={form.address} autoCapitalize="sentences" onChangeText={(v) => setForm({ ...form, address: v })} />{errors.address ? <Muted>{t(errors.address)}</Muted> : null}</> : null}
          {asked.includes('city') ? <><Field label={t('İl')} value={form.city} autoCapitalize="words" onChangeText={(v) => setForm({ ...form, city: v })} />{errors.city ? <Muted>{t(errors.city)}</Muted> : null}</> : null}
          <Button title={busy ? t('İşleniyor...') : t('Kaydet ve ödemeye geç')} disabled={busy || disabled} onPress={submitBilling} />
        </View>
      ) : (
        <Button title={busy ? t('İşleniyor...') : payTitle} disabled={busy || disabled} onPress={() => void checkout()} />
      )}
      <Muted>{t(HOSTED_PAY_NOTE)}</Muted>
      <LiraPaymentNote />
      <ErrorBanner message={msg} />
    </View>
  );
}

/**
 * Asks the backend which checkout mode the order's intent has. HOSTED_PAGE shows the hosted payment; anything else (and an
 * error: the TEST buttons then show the same error on press) renders `children`, the existing TEST buttons.
 */
export function OrderPayMode({ orderId, onDone, disabled, guard, children }: { orderId: string; onDone: () => void; disabled?: boolean; guard?: () => boolean; children: ReactNode }) {
  const { t } = useT();
  const [mode, setMode] = useState<'loading' | 'hosted' | 'test'>('loading');
  useEffect(() => {
    let alive = true;
    hostedApi.mode()
      .then((m) => { if (alive) setMode(m.checkoutMode === 'HOSTED_PAGE' ? 'hosted' : 'test'); })
      .catch(() => { if (alive) setMode('test'); });
    return () => { alive = false; };
  }, [orderId]);
  if (mode === 'loading') return <Muted>{t('Ödeme seçenekleri hazırlanıyor…')}</Muted>;
  if (mode === 'hosted') return <HostedPay orderId={orderId} onDone={onDone} disabled={disabled} guard={guard} createIntent={async () => (await ordersApi.createIntent(orderId)).id} />;
  return <>{children}</>;
}

const makeStyles = (_t: Theme) => StyleSheet.create({
  root: { gap: space.sm },
});
