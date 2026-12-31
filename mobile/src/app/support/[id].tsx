import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { useLocalSearchParams } from 'expo-router';
import { useAsync } from '@/features/useAsync';
import { canClose, canReply, ROLE_LABEL, STATUS_LABEL, supportApi, supportErrorMessage, validateMessage, type SupportCase } from '@/features/support/api';
import { AsyncView, Button, ErrorBanner, Field } from '@/components/ui';
import { StatusPill } from '@/components/StatusPill';
import { Hint, StackScreen, useAccountStyles } from '@/features/account/AccountUi';
import { expectedReplyText } from '@/features/support/hours';
import { space, type Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

const makeStyles = ({ color, radius, card }: Theme) => StyleSheet.create({
  bubble: { maxWidth: '88%', gap: space.xs, padding: space.md, borderRadius: radius.lg },
  me: { alignSelf: 'flex-end', backgroundColor: color.primaryContainer },
  other: { alignSelf: 'flex-start', backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor },
});

export default function SupportThread() {
  const { id, created } = useLocalSearchParams<{ id: string; created?: string }>();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { t, locale } = useT();
  const accountStyles = useAccountStyles();
  const state = useAsync(() => supportApi.myGet(id), [id]);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function reply() {
    const err = validateMessage(body, t);
    if (err) { setMsg(err); return; }
    setBusy(true); setMsg(null);
    try { await supportApi.myReply(id, body.trim()); setBody(''); state.reload(); }
    catch (e) { setMsg(supportErrorMessage(e as Error & { status?: number; code?: string | null }, t)); state.reload(); }
    finally { setBusy(false); }
  }
  async function close() {
    setBusy(true); setMsg(null);
    try { await supportApi.myClose(id); state.reload(); }
    catch (e) { setMsg(supportErrorMessage(e as Error & { status?: number; code?: string | null }, t)); }
    finally { setBusy(false); }
  }

  return (
    <StackScreen title={t('Destek talebi')}>
      <AsyncView<SupportCase> state={state} emptyText={t('Talep bulunamadı.')}>
        {(c) => (
          <>
            <Text {...subHeading} style={[type.headlineLg, { color: color.onSurface }]}>{c.subject}</Text>
            <StatusPill tone={c.status === 'CLOSED' ? 'neutral' : c.status === 'ANSWERED' ? 'success' : 'warning'} text={t('Durum: {status}', { status: t(STATUS_LABEL[c.status]) })} />
            {created === '1' ? <Hint>{expectedReplyText(new Date(c.createdAt), c.id.slice(0, 8), t)}</Hint> : null}
            {(c.messages ?? []).map((m) => {
              const mine = m.authorRole === 'CUSTOMER';
              return (
                <View key={m.id} style={[s.bubble, mine ? s.me : s.other]}>
                  <Text style={[type.labelSm, { color: mine ? color.onPrimaryContainer : color.onSurfaceVariant }]}>{t(ROLE_LABEL[m.authorRole])}</Text>
                  <Text style={[type.bodyLg, { color: mine ? color.onPrimaryContainer : color.onSurface }]}>{m.body}</Text>
                  <Text style={[accountStyles.meta, mine && { color: color.onPrimaryContainer }]}>{new Date(m.createdAt).toLocaleString(locale)}</Text>
                </View>
              );
            })}
            <ErrorBanner message={msg} />
            {canReply(c.status, 'CUSTOMER') ? (
              <>
                <Field label={t('Yanıtınız')} value={body} onChangeText={setBody} multiline autoCapitalize="sentences" />
                <Button title={busy ? t('Gönderiliyor...') : t('Yanıtla')} disabled={busy} onPress={reply} />
              </>
            ) : <Hint>{t('Bu talep kapatıldı.')}</Hint>}
            {canClose(c.status, 'CUSTOMER') ? <Button kind="secondary" title={t('Talebi kapat')} disabled={busy} onPress={close} /> : null}
          </>
        )}
      </AsyncView>
    </StackScreen>
  );
}
