// CHANGE-DATE-CONTRACT (D138), one path: twin of frontend/src/components/DateChangeFlow.tsx. The line on the hotel, search,
// cart and order screens and, on the new order, the automatic link plus step 2. Texts and rules: ./dateChangeFlow.ts.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { api, ApiError } from '@/api';
import { Button, Card, ErrorBanner, Muted } from '@/components/ui';
import { useT } from '@/i18n/LanguageContext';
import { useTheme } from '@/theme/ThemeContext';
import {
  DATE_CHANGE_CONFIRM, DATE_CHANGE_DONE, DATE_CHANGE_LINE, DATE_CHANGE_PAY_FIRST, DATE_CHANGE_STEP2, clearDateChange, orderToLink, readDateChange,
  dateChangeInstead, dateChangeMismatch, saveDateChange, subscribeDateChange, type ActiveDateChange,
} from './dateChangeFlow';
import type { DateChangeOptions, DateChangeView } from './rebook';

const e = encodeURIComponent;

/** The remembered date change of the running app, live across screens. */
export function useActiveDateChange(): ActiveDateChange | null {
  return useSyncExternalStore(subscribeDateChange, readDateChange, readDateChange);
}

/** "Tarih değiştiriyorsunuz: Mavi Konak Kaş, 22-25 Ocak" with "Vazgeç". */
export function DateChangeBar() {
  const { t, locale } = useT();
  const { color, type } = useTheme();
  const active = useActiveDateChange();
  if (!active) return null;
  const instead = dateChangeInstead(active, locale, t);
  return (
    <Card>
      <View accessibilityRole="summary" testID="date-change-bar" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <MaterialCommunityIcons name="calendar-sync" size={20} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
        <Text style={{ ...type.bodyMd, color: color.onSurface, flex: 1 }}>{t(DATE_CHANGE_LINE, { label: active.label })}{instead ? `\n${instead}` : ''}</Text>
      </View>
      <Button kind="secondary" title={t('Vazgeç')} onPress={clearDateChange} />
    </Card>
  );
}

/** y3-isitme-engelli-2: the stopping sentence when the offer's days are not the chosen days of the date change. */
export function useDateChangeMismatch(vertical: string, from: string | null | undefined, to: string | null | undefined): string | null {
  const { t, locale } = useT();
  return dateChangeMismatch(useActiveDateChange(), vertical, from, to, locale, t);
}

/** New order screen: links it to the remembered old item, then step 1 (pay) or step 2 with the refund. */
export function DateChangeSteps({ created, changes, money, onChanged }: {
  created: { id: string; items?: { vertical: string }[] | null } | null; changes: DateChangeView[];
  money: (v: number, currency: string) => string; onChanged: () => void;
}) {
  const { t } = useT();
  const active = useActiveDateChange();
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refund, setRefund] = useState<number | null>(null);
  const [seen, setSeen] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);

  const target = orderToLink(active, created);
  const tried = useRef<string | null>(null);
  useEffect(() => {
    if (!active || !target || tried.current === target) return;
    tried.current = target;
    api.post<DateChangeView>(`/api/orders/${e(active.oldOrderId)}/items/${e(active.oldItemId)}/date-change`, { newOrderId: target })
      .then((r) => { saveDateChange({ ...active, newOrderId: target, changeId: r?.id ?? null }); onChanged(); })
      .catch((err: unknown) => {
        setMsg(err instanceof ApiError ? err.message : t('Yeni sipariş eski rezervasyona bağlanamadı. Eski siparişinizden elle seçebilirsiniz.'));
        clearDateChange();
      });
  }, [active, target, onChanged, t]);

  const change = active?.newOrderId ? changes.find((c) => c.oldItemId === active.oldItemId && c.newOrderId === active.newOrderId) ?? null : null;
  const loadRefund = useCallback(async () => {
    if (!active) return null;
    const o = await api.get<DateChangeOptions>(`/api/orders/${e(active.oldOrderId)}/items/${e(active.oldItemId)}/date-change`);
    setRefund(o.refund ?? 0);
    return o.refund ?? 0;
  }, [active]);
  const paid = !!change?.newOrderPaid;
  useEffect(() => {
    // the refund arrives after the request (setState after await), never in the effect body itself
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (paid && refund === null) loadRefund().catch(() => { /* the button stays, the server answers with the amount */ });
  }, [paid, refund, loadRefund]);

  if (done) return <Card><Muted>{t(DATE_CHANGE_DONE)}</Muted></Card>;
  if (msg && !change) return <View accessibilityLiveRegion="polite"><ErrorBanner message={msg} /></View>;
  if (!active || !change) return null;

  const complete = async () => {
    setBusy(true); setMsg(null);
    try {
      await api.post(`/api/orders/date-changes/${e(change.id)}/complete`, { seenRefund: seen ?? refund });
      clearDateChange();
      setDone(true);
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DATE_CHANGE_COST_CHANGED') {
        const fresh = await loadRefund().catch(() => null);
        if (fresh !== null) setSeen(fresh);
      } else {
        setMsg(err instanceof ApiError ? err.message : t('İşlem yapılamadı.'));
      }
    } finally { setBusy(false); }
  };

  return (
    <Card>
      {!paid ? <Muted>{t(DATE_CHANGE_PAY_FIRST)}</Muted> : (
        <>
          {seen !== null ? <Muted>{t('İade tutarı değişti. Yeni tutarı onaylayın.')}</Muted> : null}
          {asking ? (
            <>
              <Muted>{t(DATE_CHANGE_CONFIRM, { label: active.label, refund: money(seen ?? refund ?? 0, active.currency) })}</Muted>
              <Button kind="danger" disabled={busy} onPress={complete} title={busy ? t('İşleniyor...') : t('Evet, eski rezervasyonu iptal et')} />
              <Button kind="secondary" disabled={busy} onPress={() => setAsking(false)} title={t('Vazgeç')} />
            </>
          ) : (
            <Button kind="danger" disabled={busy || refund === null} onPress={() => setAsking(true)}
              title={t(DATE_CHANGE_STEP2, { refund: money(seen ?? refund ?? 0, active.currency) })} />
          )}
        </>
      )}
      <View accessibilityLiveRegion="polite"><ErrorBanner message={msg} /></View>
    </Card>
  );
}
