import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { BusPlateLine } from '@/features/bus/BusPlateLine';
import QRCode from 'react-native-qrcode-svg';
import { ordersApi } from '@/features/orders/api';
import { StyleSheet, Text, View } from 'react-native';
import { busApi } from '@/features/bus/api';
import { useT } from '@/i18n/LanguageContext';
import { TermHelp } from '@/components/TermHelp';
import {
  boardingInstant, eTicketPartyLines, eTicketTime, ETICKET_CANCELLED_BAND, isETicketCancelled, type BusETicket,
} from '@/features/bus/eticket';
import { GENDER_LABEL } from '@/features/bus/seats';
import { guardianLine } from '@/features/bus/guardian';
import { busPolicyText, money } from '@/features/format';
import { useAsync } from '@/features/useAsync';
import { AsyncView, Muted, Screen } from '@/components/ui';
import { AppHeader } from '@/components/AppHeader';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

/** The part of a local "dd.MM.yyyy HH:mm" string left of / right of the blank. */
function splitTime(iso: string | null, lang: 'tr' | 'en'): { date: string; clock: string } {
  const [date = '', clock = ''] = eTicketTime(iso, lang).split(' ');
  return { date, clock };
}

function Perforation() {
  const s = useStyles(makeStyles);
  return (
    <View style={s.perfRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[s.notch, { left: -(space.lg + 10) }]} />
      <View style={s.perfClip}><View style={s.perfLine} /></View>
      <View style={[s.notch, { right: -(space.lg + 10) }]} />
    </View>
  );
}

export function BusETicketCard({ ticket, policy }: { ticket: BusETicket; policy?: string | null }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { t: tx, lang } = useT();
  const cancelled = isETicketCancelled(ticket);
  const dep = splitTime(ticket.boardingAt, lang);
  const arr = splitTime(ticket.arrivalAt, lang);
  const party = eTicketPartyLines(ticket, tx);
  return (
    <View style={s.ticket} testID="bus-eticket">
      {cancelled ? (
        <View style={s.band} accessibilityRole="alert" testID="bus-eticket-cancelled">
          <Text style={s.bandText}>{tx(ETICKET_CANCELLED_BAND)}</Text>
        </View>
      ) : null}
      <View style={[s.body, cancelled && s.dim]}>
        <View style={s.route}>
          <View style={s.end}>
            <Text style={[type.displayLgMobile, { color: color.onSurface }]}>{dep.clock || '-'}</Text>
            <Text style={[type.labelLg, { color: color.onSurface }]} numberOfLines={2}>{ticket.boardingStop ?? tx('Biniş durağı')}</Text>
            <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{dep.date}</Text>
          </View>
          <View style={s.line} accessibilityElementsHidden importantForAccessibility="no" />
          <View style={[s.end, { alignItems: 'flex-end' }]}>
            <Text style={[type.displayLgMobile, { color: color.onSurface }]}>{arr.clock || '-'}</Text>
            <Text style={[type.labelLg, { color: color.onSurface, textAlign: 'right' }]} numberOfLines={2}>{ticket.alightingStop ?? tx('İniş durağı')}</Text>
            <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{arr.date}</Text>
          </View>
        </View>
      </View>
      <Perforation />
      <View style={[s.body, cancelled && s.dim]}>
        <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>PNR</Text>
        <TermHelp term="PNR" />
        <Text style={[s.pnr, { fontFamily: type.monoMd.fontFamily, fontVariant: type.monoMd.fontVariant, color: color.onSurface }, cancelled && s.struck]} accessibilityLabel={`PNR ${ticket.pnr}`} selectable>{ticket.pnr}</Text>
        {ticket.booking.tickets.map((st) => (
          <View key={st.id} style={s.seat} testID={`bus-eticket-seat-${st.seatNo}`}>
            <View style={s.seatNo}><Text style={[type.titleMd, { fontVariant: type.monoMd.fontVariant, color: color.onPrimaryContainer }]}>{st.seatNo}</Text></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[type.titleMd, { color: color.onSurface }]}>{st.passengerName}</Text>
              <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>
                {`${tx(GENDER_LABEL[st.gender])}${st.identityNumber ? ` · ${st.identityNumber}` : ''} · ${money(st.price, ticket.booking.currency)}`}
              </Text>
              {guardianLine(st.guardianName, tx) ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{guardianLine(st.guardianName, tx)}</Text> : null}
              <Text style={[type.monoSm, { color: color.onSurfaceVariant }]} selectable>{tx('Bilet no: {number}', { number: st.id })}</Text>
            </View>
          </View>
        ))}
        <Text style={[type.titleMd, { color: color.onSurface }]}>{tx('Toplam: {amount}', { amount: money(ticket.booking.totalAmount, ticket.booking.currency) })}</Text>
      </View>
      {party.length > 0 || (!cancelled && policy) ? (
        <View style={[s.body, s.fine]}>
          {party.map((l) => <Text key={l} style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{l}</Text>)}
          {party.length > 0 ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}><TermHelp term="Taşıyıcı" showWord /><TermHelp term="Yetki belgesi" showWord /></View> : null}
          {!cancelled && policy ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{tx('İptal koşulları: {rule}', { rule: policy })}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

/** Bus e-ticket (BUS-COMPLIANCE-CONTRACT.md section 6.2), opened from the bus item of an order. id = bus booking id. */
export default function BusETicketScreen() {
  const router = useRouter();
  const { id, policy, hours, order, item } = useLocalSearchParams<{ id: string; policy?: string; hours?: string; order?: string; item?: string }>();
  const state = useAsync(() => busApi.eTicket(id), [id]);
  const qr = useAsync(async () => (order && item ? (await ordersApi.vouchers(order)).find((v) => v.orderItemId === item) ?? null : null), [order, item], !!order && !!item);
  const rule = policy ? { policy, freeHoursBefore: hours ? Number(hours) : null } : null;
  const { t: tx } = useT();
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title={tx('Otobüs e-bileti')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/orders'))} />
      <Screen>
        <AsyncView<BusETicket> state={state} emptyText={tx('E-bilet bulunamadı.')}>
          {(t) => (
            <>
              {qr.data?.payload ? (
                <View style={{ alignItems: 'center', gap: 8 }} accessible accessibilityRole="image"
                  accessibilityLabel={tx('Biniş karekodu. Binişte görevliye bu ekranı gösterin.')}>
                  <View style={{ backgroundColor: 'white', padding: 12, borderRadius: 12 }}><QRCode value={qr.data.payload} size={200} color="black" backgroundColor="white" /></View>
                  <Muted>{tx('Biniş karekodu')}</Muted>
                </View>
              ) : null}
              <BusETicketCard ticket={t} policy={rule ? busPolicyText(rule, boardingInstant(t.boardingAt), undefined, tx) : null} />
              {order && item ? <BusPlateLine orderId={order} itemId={item} /> : null}
              <Muted>{tx('Biniş sırasında bu ekranı ve kimliğinizi gösterin.')}</Muted>
            </>
          )}
        </AsyncView>
      </Screen>
    </View>
  );
}

const makeStyles = ({ color, radius, name }: Theme) => StyleSheet.create({
  ticket: {
    backgroundColor: name === 'light' ? color.surfaceLowest : color.surfaceLow, borderRadius: radius.lg, overflow: 'hidden',
    borderWidth: name === 'light' ? 1 : 0, borderColor: color.outlineVariant,
  },
  band: { backgroundColor: color.error, paddingVertical: space.md, alignItems: 'center' },
  bandText: { color: color.onError, fontSize: 18, fontWeight: '700' },
  body: { padding: space.lg, gap: space.sm },
  dim: { opacity: 0.55 },
  fine: { gap: space.xs, borderTopWidth: 1, borderTopColor: color.outlineVariant },
  route: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  end: { flex: 1, gap: 2 },
  line: { width: 28, height: 2, marginTop: 16, backgroundColor: color.outline },
  perfRow: { height: 20, justifyContent: 'center', marginHorizontal: space.lg },
  perfClip: { height: 1, overflow: 'hidden' },
  perfLine: { height: 3, borderWidth: 1, borderStyle: 'dashed', borderColor: color.outline },
  notch: { position: 'absolute', width: 20, height: 20, borderRadius: 10, backgroundColor: color.surface, top: 0 },
  pnr: { fontSize: 30, lineHeight: 36, fontWeight: '700' },
  struck: { textDecorationLine: 'line-through' },
  seat: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start', paddingTop: space.sm },
  seatNo: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: color.primaryContainer, alignItems: 'center', justifyContent: 'center' },
});
