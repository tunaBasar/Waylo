import { useState } from 'react';
import { Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { Pressable } from '@/components/Tap';
import { Card, Muted } from '@/components/ui';
import { useAsync } from '@/features/useAsync';
import { useTheme } from '@/theme/ThemeContext';
import { loyaltyApi } from './api';
import { balanceText, historyRows, orderLoyaltyLines } from './rules';

const day = (iso: string) => new Date(iso).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' });

/** LOYALTY-CONTRACT.md 5 (profile): balance in points and TL, "Nasıl çalışır?" and the ledger history. */
export function LoyaltySection() {
  const { color, type } = useTheme();
  const state = useAsync(() => loyaltyApi.mine(20), []);
  const [open, setOpen] = useState(false);
  const d = state.data;
  if (!d) return state.error ? <Muted>Puan bilgisi şu an alınamadı.</Muted> : null;
  return (
    <Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>Puanlarım</Text>
        <Text style={[type.labelLg, { color: color.primary }]}>{balanceText(d.points)}</Text>
      </View>
      {d.heldPoints > 0 ? <Muted>{`${d.heldPoints.toLocaleString('tr-TR')} puan ödemesi bekleyen siparişte ayrıldı.`}</Muted> : null}
      <Pressable accessibilityRole="button" onPress={() => setOpen((o) => !o)}>
        <Text style={[type.labelLg, { color: color.primary }]}>Nasıl çalışır?</Text>
      </Pressable>
      {open ? d.howItWorks.map((t) => <Muted key={t}>{`• ${t}`}</Muted>) : null}
      {d.history.length === 0 ? <Muted>Henüz puan hareketi yok.</Muted> : historyRows(d.history).map((r) => (
        <View key={r.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          {/* The text wraps and the points keep their full width (11.12 emulator: "+5.000" was cut off at the card edge). */}
          <View style={{ flex: 1, minWidth: 0 }}><Muted>{`${day(r.createdAt)} · ${r.text}`}</Muted></View>
          <Text style={[type.labelLg, { flexShrink: 0, color: r.delta.startsWith('-') ? color.error : color.success }]}>{r.delta}</Text>
        </View>
      ))}
    </Card>
  );
}

/** Order detail: "Bu siparişte 1.250 puan kullanıldı" / "Bu siparişten 980 puan kazandınız". */
export function OrderLoyaltyLines({ orderId }: { orderId: string }) {
  const state = useAsync(() => loyaltyApi.forOrder(orderId), [orderId]);
  const lines = state.data ? orderLoyaltyLines(state.data) : [];
  if (lines.length === 0) return null;
  return <>{lines.map((l) => <Muted key={l}>{l}</Muted>)}</>;
}
