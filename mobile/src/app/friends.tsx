import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ApiError } from '@/api';
import type { Theme } from '@/theme/theme';
import { space } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { Button, ErrorBanner, Field } from '@/components/ui';
import { EmptyNote, Section, StackScreen, SuccessNote } from '@/features/account/AccountUi';
import { useAsync } from '@/features/useAsync';
import { friendsApi } from '@/features/split/api';
import { FRIEND_REQUEST_SENT, isEmail, splitErrorMessage } from '@/features/split/rules';
import { RowButton } from '@/features/split/SplitUi';
import { useT } from '@/i18n/LanguageContext';
import { errorText } from '@/i18n/error-text';

export default function FriendsScreen() {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { t, lang } = useT();
  const friends = useAsync(() => friendsApi.list(), []);
  const requests = useAsync(() => friendsApi.requests(), []);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(fn: () => Promise<unknown>, okText?: string) {
    setBusy(true); setMsg(null);
    try { await fn(); if (okText) setMsg({ ok: true, text: t(okText) }); friends.reload(); requests.reload(); }
    catch (e) { setMsg({ ok: false, text: e instanceof ApiError ? splitErrorMessage(e) : errorText(e, t, lang, 'İşlem başarısız') }); }
    finally { setBusy(false); }
  }
  async function add() {
    if (!isEmail(email)) { setMsg({ ok: false, text: t('Geçerli bir e-posta adresi girin.') }); return; }
    await run(() => friendsApi.request(email), FRIEND_REQUEST_SENT);
    setEmail('');
  }

  const incoming = requests.data?.incoming ?? [];
  const outgoing = requests.data?.outgoing ?? [];
  const list = friends.data ?? [];
  return (
    <StackScreen title={t('Arkadaşlarım')}>
      <Section title={t('Arkadaş ekle')}>
        <Field label={t('E-posta')} value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" />
        {msg ? (msg.ok ? <SuccessNote text={msg.text} /> : <ErrorBanner message={msg.text} />) : null}
        <Button title={busy ? t('İşleniyor...') : t('İstek gönder')} disabled={busy} onPress={add} />
      </Section>
      {incoming.length > 0 ? (
        <Section title={t('Gelen istekler')}>
          {incoming.map((r) => (
            <View key={r.id} style={s.row}>
              <Text style={[type.bodyLg, { color: color.onSurface, flex: 1 }]}>{r.displayName}</Text>
              <RowButton title={t('Kabul et')} label={t('{name} isteğini kabul et', { name: r.displayName })} disabled={busy} onPress={() => run(() => friendsApi.accept(r.id))} />
              <RowButton title={t('Reddet')} label={t('{name} isteğini reddet', { name: r.displayName })} tone="neutral" disabled={busy} onPress={() => run(() => friendsApi.decline(r.id))} />
            </View>
          ))}
        </Section>
      ) : null}
      {outgoing.length > 0 ? (
        <Section title={t('Gönderilen istekler')}>
          {outgoing.map((r) => (
            <View key={r.id} style={s.row}>
              <Text style={[type.bodyLg, { color: color.onSurface, flex: 1 }]}>{r.displayName}</Text>
              <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t('Yanıt bekleniyor')}</Text>
            </View>
          ))}
        </Section>
      ) : null}
      <Section title={t('Arkadaşlar')}>
        {friends.error ? <ErrorBanner message={friends.error} /> : null}
        {!friends.loading && !friends.error && list.length === 0 ? <EmptyNote icon="account-multiple-outline" text={t('Henüz arkadaşınız yok. E-posta ile istek gönderebilirsiniz.')} /> : null}
        {list.map((f) => (
          <View key={f.userId} style={s.row}>
            <Text style={[type.bodyLg, { color: color.onSurface, flex: 1 }]}>{f.displayName}</Text>
            <RowButton title={t('Çıkar')} label={t('{name} arkadaşlıktan çıkar', { name: f.displayName })} tone="danger" disabled={busy} onPress={() => run(() => friendsApi.remove(f.userId))} />
          </View>
        ))}
      </Section>
    </StackScreen>
  );
}

const makeStyles = (_t: Theme) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
});
