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

export default function FriendsScreen() {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const friends = useAsync(() => friendsApi.list(), []);
  const requests = useAsync(() => friendsApi.requests(), []);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(fn: () => Promise<unknown>, okText?: string) {
    setBusy(true); setMsg(null);
    try { await fn(); if (okText) setMsg({ ok: true, text: okText }); friends.reload(); requests.reload(); }
    catch (e) { setMsg({ ok: false, text: e instanceof ApiError ? splitErrorMessage(e) : e instanceof Error ? e.message : 'İşlem başarısız' }); }
    finally { setBusy(false); }
  }
  async function add() {
    if (!isEmail(email)) { setMsg({ ok: false, text: 'Geçerli bir e-posta adresi girin.' }); return; }
    await run(() => friendsApi.request(email), FRIEND_REQUEST_SENT);
    setEmail('');
  }

  const incoming = requests.data?.incoming ?? [];
  const outgoing = requests.data?.outgoing ?? [];
  const list = friends.data ?? [];
  return (
    <StackScreen title="Arkadaşlarım">
      <Section title="Arkadaş ekle">
        <Field label="E-posta" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" />
        {msg ? (msg.ok ? <SuccessNote text={msg.text} /> : <ErrorBanner message={msg.text} />) : null}
        <Button title={busy ? 'İşleniyor...' : 'İstek gönder'} disabled={busy} onPress={add} />
      </Section>
      {incoming.length > 0 ? (
        <Section title="Gelen istekler">
          {incoming.map((r) => (
            <View key={r.id} style={s.row}>
              <Text style={[type.bodyLg, { color: color.onSurface, flex: 1 }]}>{r.displayName}</Text>
              <RowButton title="Kabul et" label={`${r.displayName} isteğini kabul et`} disabled={busy} onPress={() => run(() => friendsApi.accept(r.id))} />
              <RowButton title="Reddet" label={`${r.displayName} isteğini reddet`} tone="neutral" disabled={busy} onPress={() => run(() => friendsApi.decline(r.id))} />
            </View>
          ))}
        </Section>
      ) : null}
      {outgoing.length > 0 ? (
        <Section title="Gönderilen istekler">
          {outgoing.map((r) => (
            <View key={r.id} style={s.row}>
              <Text style={[type.bodyLg, { color: color.onSurface, flex: 1 }]}>{r.displayName}</Text>
              <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>Yanıt bekleniyor</Text>
            </View>
          ))}
        </Section>
      ) : null}
      <Section title="Arkadaşlar">
        {friends.error ? <ErrorBanner message={friends.error} /> : null}
        {!friends.loading && !friends.error && list.length === 0 ? <EmptyNote icon="account-multiple-outline" text="Henüz arkadaşınız yok. E-posta ile istek gönderebilirsiniz." /> : null}
        {list.map((f) => (
          <View key={f.userId} style={s.row}>
            <Text style={[type.bodyLg, { color: color.onSurface, flex: 1 }]}>{f.displayName}</Text>
            <RowButton title="Çıkar" label={`${f.displayName} arkadaşlıktan çıkar`} tone="danger" disabled={busy} onPress={() => run(() => friendsApi.remove(f.userId))} />
          </View>
        ))}
      </Section>
    </StackScreen>
  );
}

const makeStyles = (_t: Theme) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
});
