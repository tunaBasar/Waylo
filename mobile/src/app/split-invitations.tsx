import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import type { Theme } from '@/theme/theme';
import { space } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { ApiError } from '@/api';
import { ErrorBanner, Muted } from '@/components/ui';
import { StatusPill } from '@/components/StatusPill';
import { EmptyNote, Section, StackScreen } from '@/features/account/AccountUi';
import { useAsync } from '@/features/useAsync';
import { money } from '@/features/format';
import { splitApi } from '@/features/split/api';
import { deadlineText, shareStatusText, splitErrorMessage } from '@/features/split/rules';
import { RowButton } from '@/features/split/SplitUi';
import { useT } from '@/i18n/LanguageContext';

export default function SplitInvitationsScreen() {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const router = useRouter();
  const { t, locale } = useT();
  const state = useAsync(() => splitApi.invitations(), []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  async function answer(orderId: string, shareId: string, accept: boolean) {
    setBusy(true); setMsg(null);
    try { await (accept ? splitApi.accept(orderId, shareId) : splitApi.decline(orderId, shareId)); state.reload(); }
    catch (e) { setMsg(e instanceof ApiError ? splitErrorMessage(e) : t('İşlem başarısız')); }
    finally { setBusy(false); }
  }

  const list = state.data ?? [];
  return (
    <StackScreen title={t('Bölüşme davetleri')}>
      <ErrorBanner message={msg ?? state.error} />
      {!state.loading && !state.error && list.length === 0 ? <EmptyNote icon="receipt-text-outline" text={t('Bekleyen davet yok.')} /> : null}
      {list.map((i) => {
        const left = deadlineText(i.deadlineAt, now);
        return (
          <Section key={i.orderId}>
            <View style={s.top}>
              <Text style={[type.titleMd, { color: color.onSurface, flex: 1 }]}>{t('{name} hesabı sizinle bölüşmek istiyor', { name: i.ownerDisplayName })}</Text>
              <StatusPill tone="warning" text={shareStatusText(i.myShareStatus)} />
            </View>
            {i.items.map((line) => <Muted key={line}>{line}</Muted>)}
            <Muted>{t('Toplam: {amount}', { amount: money(i.totalAmount, i.currency, locale) })}</Muted>
            <Text style={[type.titleMd, { color: color.onSurface }]}>{t('Payınız: {amount}', { amount: money(i.myShareAmount, i.currency, locale) })}</Text>
            {left ? <Muted>{t('Kalan süre: {duration}', { duration: left })}</Muted> : null}
            <View style={s.actions}>
              {i.myShareStatus === 'INVITED' ? (
                <>
                  <RowButton title={t('Kabul et')} label={t('Daveti kabul et')} disabled={busy} onPress={() => answer(i.orderId, i.myShareId, true)} />
                  <RowButton title={t('Reddet')} label={t('Daveti reddet')} tone="neutral" disabled={busy} onPress={() => answer(i.orderId, i.myShareId, false)} />
                </>
              ) : null}
              <RowButton title={t('Siparişi aç')} label={t('Siparişi aç')} tone="neutral" onPress={() => router.push(`/orders/${i.orderId}` as Href)} />
            </View>
          </Section>
        );
      })}
    </StackScreen>
  );
}

const makeStyles = (_t: Theme) => StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
