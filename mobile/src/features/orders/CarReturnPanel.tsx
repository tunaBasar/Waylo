import { useEffect, useState } from 'react';
import { Image, Text, TextInput, View } from 'react-native';
import { api } from '@/api';
import { API_URL } from '@/config';
import { defaultTokenStore } from '@/api/tokenStore';
import { Button, Card, Muted } from '@/components/ui';
import { supportApi } from '@/features/support/api';
import { space } from '@/theme/theme';
import { useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import {
  CHARGES_NOTICE, DEPOSIT_NOTICE, depositAfterReturnText, OBJECTION_TOPIC, chargeText, conditionText, fuelLabel, type CarMoney, type ReturnDetail,
} from '@/features/orders/car-return';

const e = encodeURIComponent;

/** DECISIONS-3112 1.5 (app twin of the web CarReturnPanel): return record with photos and "İtiraz et" on the order. */
export function CarReturnPanel({ orderId, itemId, currency }: { orderId: string; itemId: string; currency: string }) {
  const { color } = useTheme();
  const { t, locale } = useT();
  const [rentalId, setRentalId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ReturnDetail | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const cars = await api.get<CarMoney[]>(`/api/orders/${e(orderId)}/car-returns`);
        const mine = (cars ?? []).find((c) => c.orderItemId === itemId);
        if (!mine || !alive) return;
        setRentalId(mine.rentalId);
        const [d, t] = await Promise.all([api.get<ReturnDetail>(`/api/rentals/${e(mine.rentalId)}/return`), defaultTokenStore.get()]);
        if (alive) { setDetail(d); setToken(t?.token ?? null); }
      } catch {
        // nothing to show
      }
    })();
    return () => { alive = false; };
  }, [orderId, itemId]);

  if (!rentalId) return null;
  const r = detail?.current;
  // car return lane 2 A and E: photos at the handover ("Teslimde") next to the return photos, and who holds the deposit
  const photoRow = (title: string, ids: string[]) => (ids.length > 0 && token ? (
    <View style={{ gap: space.xs }}>
      <Muted>{title}</Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {ids.map((p, i) => (
          <Image key={p} accessibilityLabel={`${title} ${t('fotoğraf')} ${i + 1}`} style={{ width: 96, height: 96, borderRadius: 12 }}
            source={{ uri: `${API_URL}/api/rentals/${e(rentalId)}/return/photos/${e(p)}`, headers: { Authorization: `Bearer ${token}` } }} />
        ))}
      </View>
    </View>
  ) : null);
  const pickupIds = detail?.facts.pickupPhotoIds ?? [];
  const deposit = <Muted>{t(DEPOSIT_NOTICE)}</Muted>;
  if (!r) {
    return (
      <View style={{ gap: space.sm }}>
        <Muted>{`${t('Araçta')}. ${t('Araç teslim alındı. Dönüşte firma iade kaydını girer.')}`}</Muted>
        {photoRow(t('Teslimde'), pickupIds)}
        {deposit}
      </View>
    );
  }

  const money = (n: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: r.currency || currency }).format(n);
  const send = async () => {
    if (!message.trim()) { setError(t('İtirazınızı kısaca yazın.')); return; }
    setBusy(true);
    setError(null);
    try {
      await supportApi.open({ orderId, orderItemId: itemId, subject: OBJECTION_TOPIC, message: message.trim() });
      setSent(true);
      setOpen(false);
    } catch {
      setError(t('Gönderilemedi. Yeniden deneyin.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Muted>{`${t('Tamamlandı')}. ${t('Araç iade kaydı')}: ${conditionText(r.condition, t)}, ${new Date(r.returnedAt).toLocaleString(locale, { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' })}`}</Muted>
      {r.returnOdometer != null ? <Muted>{`${t('Dönüşte km')}: ${r.returnOdometer}`}</Muted> : null}
      {r.returnFuel != null ? <Muted>{`${t('Dönüşte yakıt')}: ${fuelLabel(r.returnFuel, t)}`}</Muted> : null}
      {r.note ? <Muted>{r.note}</Muted> : null}
      {photoRow(t('Teslimde'), pickupIds)}
      {photoRow(pickupIds.length > 0 ? t('Dönüşte') : t('İade fotoğrafı'), r.photoIds)}
      {r.charges.map((c, i) => <Muted key={i}>{`${chargeText(c.type, t)}${c.note ? `: ${c.note}` : ''}: ${money(c.amount)}`}</Muted>)}
      {r.charges.length > 0 ? <Muted>{`${t('Toplam')}: ${money(r.chargesTotal)}. ${t(CHARGES_NOTICE)}`}</Muted> : null}
      {depositAfterReturnText(detail?.facts.depositAmount, r.chargesTotal ?? 0, money, t) ? <Text style={{ color: color.onSurface, fontWeight: '600' }} testID="deposit-after">{depositAfterReturnText(detail?.facts.depositAmount, r.chargesTotal ?? 0, money, t)}</Text> : null}
      {deposit}
      {sent ? <Muted>{t('İtirazınız alındı. Destek taleplerinizden izleyebilirsiniz.')}</Muted> : open ? (
        <View style={{ gap: space.sm }}>
          <TextInput accessibilityLabel={t('İtirazınız')} value={message} onChangeText={setMessage} multiline maxLength={2000}
            style={{ minHeight: 88, borderWidth: 1, borderColor: error ? color.error : color.outlineVariant, borderRadius: 12, padding: 8, color: color.onSurface }} />
          {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: color.error }}>{error}</Text> : null}
          <Muted>{t('İtirazınız firmaya ve Waylo operasyon ekibine iletilir.')}</Muted>
          <Button title={busy ? t('Gönderiliyor...') : t('İtirazı gönder')} disabled={busy} onPress={() => { void send(); }} />
          <Button kind="secondary" title={t('Vazgeç')} onPress={() => setOpen(false)} />
        </View>
      ) : (
        <Button kind="secondary" title={t('İtiraz et')} onPress={() => setOpen(true)} />
      )}
    </Card>
  );
}
