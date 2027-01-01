import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ApiError } from '@/api';
import { useAuth } from '@/features/auth/AuthContext';
import { setReturnTo } from '@/features/auth/gate';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { priceAlertsApi } from './api';
import { ALERT_SET_TEXT, alertChannelText, sameAlert } from './hotelAlert';
import { ALERT_CREATED_TEXT, ALERT_EXISTS_TEXT, alertErrorText, findExistingAlert, type PriceAlertRequest } from './helpers';

/** "Fiyat alarmı kur" under the results of a search. Guests go to login and come back to `returnPath`. */
export function PriceAlertButton({ request, returnPath }: { request: PriceAlertRequest; returnPath: string }) {
  const router = useRouter();
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { user } = useAuth();
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  // The result belongs to one exact search: a new search shows no stale text.
  const sig = `${request.vertical}|${request.origin}|${request.destination}|${request.travelDate}|${request.adults ?? 1}|${request.vertical === 'HOTEL' ? `${request.checkOut}|${request.rooms}|${request.childrenAges.join(',')}|${request.wishedPrice ?? ''}` : ''}`;
  const [result, setResult] = useState<{ sig: string; text: string; ok: boolean } | null>(null);
  // o3: an alert already set for this search turns the button into "Alarm kurulu, düzenle" (to the alert list)
  const [setSig, setSetSig] = useState<string | null>(null);
  useEffect(() => {
    if (!user) return;
    let live = true;
    void priceAlertsApi.list().then((l) => { if (live && sameAlert(l, request)) setSetSig(sig); }).catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per exact search (sig) and user
  }, [user, sig]);

  async function create() {
    if (!user) { setReturnTo(returnPath); router.navigate('/(auth)/login'); return; }
    setBusy(true); setResult(null);
    try {
      // D130: a hotel alert's key has more than route and date; the server answers the existing one itself
      const existing = request.vertical === 'HOTEL' ? null : findExistingAlert(await priceAlertsApi.list(), request);
      if (existing) { setResult({ sig, text: t(ALERT_EXISTS_TEXT), ok: true }); setSetSig(sig); return; }
      await priceAlertsApi.create(request);
      setResult({ sig, text: `${t(ALERT_CREATED_TEXT)} ${alertChannelText(request.vertical, t)}`, ok: true });
      setSetSig(sig);
    } catch (e) {
      setResult({ sig, text: alertErrorText(e instanceof ApiError ? e : {}, t), ok: false });
    } finally { setBusy(false); }
  }

  const shown = result && result.sig === sig ? result : null;
  return (
    <View style={s.wrap}>
      {setSig === sig ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t(ALERT_SET_TEXT)} onPress={() => router.navigate('/price-alerts' as never)} style={s.btn}>
          <MaterialCommunityIcons name="bell-check-outline" size={20} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
          <Text style={s.btnText}>{t(ALERT_SET_TEXT)}</Text>
        </Pressable>
      ) : (
      <Pressable accessibilityRole="button" accessibilityLabel={t('Fiyat alarmı kur')} accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={create} style={[s.btn, busy && s.busy]}>
        <MaterialCommunityIcons name="bell-outline" size={20} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
        <Text style={s.btnText}>{t('Fiyat alarmı kur')}</Text>
      </Pressable>
      )}
      <View accessibilityLiveRegion="polite">
        {shown ? <Text accessibilityRole={shown.ok ? undefined : 'alert'} style={shown.ok ? s.ok : s.err}>{shown.text}</Text> : null}
      </View>
    </View>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  wrap: { gap: space.sm },
  btn: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingHorizontal: space.lg, borderRadius: radius.md, borderWidth: 1, borderColor: color.primary },
  busy: { opacity: 0.5 },
  btnText: { ...type.labelLg, color: color.primary },
  ok: { ...type.bodyMd, color: color.onSurface },
  err: { ...type.bodyMd, color: color.error },
});
