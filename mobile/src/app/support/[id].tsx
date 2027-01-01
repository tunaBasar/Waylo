import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { API_URL } from '@/config';
import { defaultTokenStore } from '@/api/tokenStore';
import { subHeading } from '@/components/a11y';
import { useLocalSearchParams } from 'expo-router';
import { useAsync } from '@/features/useAsync';
import { markSeen } from '@/features/support/seen';
import { OUTCOME_LABEL, OUTCOME_NOTICE, canClose, canReply, reopenHint, resolvedLabel, ROLE_LABEL, statusLabel, supportApi, supportErrorMessage, validateMessage, type SupportCase } from '@/features/support/api';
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
  useEffect(() => { if (state.data) void markSeen(state.data.id); }, [state.data]);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void defaultTokenStore.get().then(v => { if (alive) setToken(v?.token ?? null); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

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
            <StatusPill tone={c.status === 'CLOSED' ? 'neutral' : c.status === 'ANSWERED' ? 'success' : 'warning'} text={t('Durum: {status}', { status: statusLabel(c.status, t) })} />
            {created === '1' ? <Hint>{expectedReplyText(new Date(c.createdAt), c.id.slice(0, 8), t)}</Hint> : null}
            {c.companyAskedAt && c.status !== 'CLOSED' ? <Hint>{t('Firmaya soru soruldu, firmanın yanıtı bekleniyor.')}</Hint> : null}
            {c.outcome ? (
              <View style={[s.bubble, s.other]} testID="support-outcome" accessibilityRole="summary">
                <Text style={[type.labelSm, { color: color.onSurface }]}>
                  {t('Sonuç: {outcome}', { outcome: t(OUTCOME_LABEL[c.outcome.outcome]) })}
                  {c.outcome.amount != null ? ` · ${new Intl.NumberFormat(locale, { style: 'currency', currency: c.outcome.currency ?? 'TRY', maximumFractionDigits: 2 }).format(c.outcome.amount)}` : ''}
                </Text>
                <Text style={[type.bodyLg, { color: color.onSurface }]}>{c.outcome.reason}</Text>
                <Text style={accountStyles.meta}>{t(OUTCOME_NOTICE)}</Text>
              </View>
            ) : null}
            {(c.messages ?? []).map((m) => {
              const mine = m.authorRole === 'CUSTOMER';
              return (
                <View key={m.id} style={[s.bubble, mine ? s.me : s.other]}>
                  <Text style={[type.labelSm, { color: mine ? color.onPrimaryContainer : color.onSurfaceVariant }]}>{t(ROLE_LABEL[m.authorRole])}{m.kind === 'COMPANY_QUESTION' ? ` · ${t('Firmaya soru')}` : m.kind === 'COMPANY_ANSWER' ? ` · ${t('Firmanın yanıtı')}` : ''}</Text>
                  <Text style={[type.bodyLg, { color: mine ? color.onPrimaryContainer : color.onSurface }]}>{m.body}</Text>
                  {(m.photoIds?.length ?? 0) > 0 ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} testID="support-message-photos">
                      {token ? (m.photoIds ?? []).map((p, i) => (
                        <Image key={p} accessibilityLabel={t('Fotoğraf {n}', { n: i + 1 })} style={{ width: 120, height: 120, borderRadius: 12 }}
                          source={{ uri: `${API_URL}/api/me/support-cases/${encodeURIComponent(c.id)}/photos/${encodeURIComponent(p)}`, headers: { Authorization: `Bearer ${token}` } }} />
                      )) : <Text style={accountStyles.meta}>{t('Fotoğraflar yükleniyor...')}</Text>}
                    </View>
                  ) : null}
                  <Text style={[accountStyles.meta, mine && { color: color.onPrimaryContainer }]}>{new Date(m.createdAt).toLocaleString(locale, { timeZone: 'Europe/Istanbul' })}</Text>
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
            {c.status === 'ANSWERED' ? <Hint>{reopenHint(t)}</Hint> : null}
            {canClose(c.status, 'CUSTOMER') ? <Button kind="secondary" title={resolvedLabel(t)} disabled={busy} onPress={close} /> : null}
          </>
        )}
      </AsyncView>
    </StackScreen>
  );
}
