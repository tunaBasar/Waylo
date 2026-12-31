import { useEffect, useState } from 'react';
import { Image, TextInput, View } from 'react-native';
import { api, ApiError } from '@/api';
import { API_URL } from '@/config';
import { defaultTokenStore } from '@/api/tokenStore';
import { Button, Card, Muted } from '@/components/ui';
import { supportApi } from '@/features/support/api';
import { space } from '@/theme/theme';
import { useTheme } from '@/theme/ThemeContext';
import {
  CHARGE_LABEL, CONDITION_LABEL, OBJECTION_TOPIC, fuelLabel, type CarMoney, type ReturnDetail,
} from '@/features/orders/car-return';

const e = encodeURIComponent;

/** DECISIONS-3112 1.5 (app twin of the web CarReturnPanel): return record with photos and "İtiraz et" on the order. */
export function CarReturnPanel({ orderId, itemId, currency }: { orderId: string; itemId: string; currency: string }) {
  const { color } = useTheme();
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
  if (!r) return <Muted>Araç teslim alındı. Dönüşte firma iade kaydını girer.</Muted>;

  const money = (n: number) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: r.currency || currency }).format(n);
  const send = async () => {
    if (!message.trim()) { setError('İtirazınızı kısaca yazın.'); return; }
    setBusy(true);
    setError(null);
    try {
      await supportApi.open({ orderId, orderItemId: itemId, subject: OBJECTION_TOPIC, message: message.trim() });
      setSent(true);
      setOpen(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gönderilemedi. Yeniden deneyin.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Muted>{`Araç iade kaydı: ${CONDITION_LABEL[r.condition]}, ${new Date(r.returnedAt).toLocaleString('tr-TR')}`}</Muted>
      {r.returnOdometer != null ? <Muted>{`Dönüşte km: ${r.returnOdometer}`}</Muted> : null}
      {r.returnFuel != null ? <Muted>{`Dönüşte yakıt: ${fuelLabel(r.returnFuel)}`}</Muted> : null}
      {r.note ? <Muted>{r.note}</Muted> : null}
      {r.photoIds.length > 0 && token ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {r.photoIds.map((p, i) => (
            <Image key={p} accessibilityLabel={`İade fotoğrafı ${i + 1}`} style={{ width: 96, height: 96, borderRadius: 12 }}
              source={{ uri: `${API_URL}/api/rentals/${e(rentalId)}/return/photos/${e(p)}`, headers: { Authorization: `Bearer ${token}` } }} />
          ))}
        </View>
      ) : null}
      {r.charges.map((c, i) => <Muted key={i}>{`${CHARGE_LABEL[c.type]}${c.note ? `: ${c.note}` : ''}: ${money(c.amount)}`}</Muted>)}
      {r.charges.length > 0 ? <Muted>{`Toplam: ${money(r.chargesTotal)}. ${r.chargesNotice}`}</Muted> : null}
      {sent ? <Muted>İtirazınız alındı. Destek taleplerinizden izleyebilirsiniz.</Muted> : open ? (
        <View style={{ gap: space.sm }}>
          <TextInput accessibilityLabel="İtirazınız" value={message} onChangeText={setMessage} multiline maxLength={2000}
            style={{ minHeight: 88, borderWidth: 1, borderColor: error ? color.error : color.outlineVariant, borderRadius: 12, padding: 8, color: color.onSurface }} />
          {error ? <Muted>{error}</Muted> : null}
          <Muted>İtirazınız firmaya ve Waylo operasyon ekibine iletilir.</Muted>
          <Button title={busy ? 'Gönderiliyor...' : 'İtirazı gönder'} disabled={busy} onPress={() => { void send(); }} />
          <Button kind="secondary" title="Vazgeç" onPress={() => setOpen(false)} />
        </View>
      ) : (
        <Button kind="secondary" title="İtiraz et" onPress={() => setOpen(true)} />
      )}
    </Card>
  );
}
