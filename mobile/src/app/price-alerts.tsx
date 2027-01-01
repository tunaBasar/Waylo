import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { useRouter, type Href } from 'expo-router';
import { priceAlertsApi } from '@/features/priceAlerts/api';
import {
  ALERT_DELETE_FAILED_TEXT, ALERT_EMPTY_TEXT, alertRoute, alertRowLabel, alertRowLines, alertSearchHref, alertStatusText, type PriceAlert,
} from '@/features/priceAlerts/helpers';
import { useAsync } from '@/features/useAsync';
import { alertChannelText } from '@/features/priceAlerts/hotelAlert';
import { EmptyNote, StackScreen } from '@/features/account/AccountUi';
import { AsyncView } from '@/components/ui';
import { StatusPill } from '@/components/StatusPill';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

function AlertRow({ alert, onOpen, onRemove, error, busy }: {
  alert: PriceAlert; onOpen: () => void; onRemove: () => void; error: string | null; busy: boolean;
}) {
  const s = useStyles(makeStyles);
  const { t, locale } = useT();
  const route = alertRoute(alert, t);
  return (
    <View style={s.card}>
      <View accessible accessibilityLabel={alertRowLabel(alert, t, locale)} style={s.info}>
        <View style={s.head}>
          <Text style={s.route}>{route}</Text>
          <StatusPill tone={alert.status === 'ACTIVE' ? 'success' : 'warning'} text={alertStatusText(alert, t)} />
        </View>
        {alertRowLines(alert, t, locale).map((l) => <Text key={l} style={s.line}>{l}</Text>)}
      </View>
      {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={s.err}>{error}</Text> : null}
      <View style={s.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Aramayı aç: {route}', { route })} onPress={onOpen} style={s.action}>
          <Text style={s.actionText}>{t('Aramayı aç')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Sil: {route}', { route })} accessibilityState={{ disabled: busy }} disabled={busy} onPress={onRemove} style={[s.action, busy && s.busy]}>
          <Text style={s.deleteText}>{t('Sil')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function PriceAlerts() {
  const router = useRouter();
  const { t } = useT();
  const state = useAsync(() => priceAlertsApi.list(), []);
  const s = useStyles(makeStyles);
  const [removed, setRemoved] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function remove(id: string) {
    setBusyId(id);
    setErrors((cur) => ({ ...cur, [id]: '' }));
    try {
      await priceAlertsApi.remove(id);
      setRemoved((cur) => [...cur, id]);
    } catch {
      setErrors((cur) => ({ ...cur, [id]: t(ALERT_DELETE_FAILED_TEXT) }));
    } finally { setBusyId(null); }
  }

  const rows = state.data ? state.data.filter((a) => !removed.includes(a.id)) : null;
  return (
    <StackScreen title={t('Fiyat alarmlarım')}>
      <Text style={s.line}>{alertChannelText(rows?.length && rows.every((a) => a.vertical === 'HOTEL') ? 'HOTEL' : 'FLIGHT', t)}{rows?.some((a) => a.vertical === 'HOTEL') && !rows.every((a) => a.vertical === 'HOTEL') ? ` ${t('Otel alarmlarında e-posta adresinize de göndeririz.')}` : ''}</Text>
      <AsyncView<PriceAlert[]> state={{ ...state, data: rows }} isEmpty={(d) => d.length === 0} emptyText="">
        {(list) => list.map((a) => (
          <AlertRow key={a.id} alert={a} busy={busyId === a.id} error={errors[a.id] || null}
            onOpen={() => router.navigate(alertSearchHref(a) as Href)} onRemove={() => { void remove(a.id); }} />
        ))}
      </AsyncView>
      {!state.loading && !state.error && rows !== null && rows.length === 0 ? <EmptyNote icon="bell-outline" text={t(ALERT_EMPTY_TEXT)} /> : null}
    </StackScreen>
  );
}

const makeStyles = ({ color, type, radius, card }: Theme) => StyleSheet.create({
  card: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  info: { gap: space.xs },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  route: { ...type.titleMd, color: color.onSurface, flex: 1 },
  line: { ...type.bodyMd, color: color.onSurfaceVariant },
  err: { ...type.bodyMd, color: color.error },
  actions: { flexDirection: 'row', gap: space.sm },
  action: { flex: 1, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: color.surfaceContainer },
  busy: { opacity: 0.5 },
  actionText: { ...type.labelLg, color: color.primary },
  deleteText: { ...type.labelLg, color: color.error },
});
