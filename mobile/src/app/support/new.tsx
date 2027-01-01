import { useState } from 'react';
import { PERSONAL_DATA_MESSAGE, PERSONAL_DATA_SUBJECT } from '@/features/account/closing';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import type { Order } from '@/api';
import { ordersApi } from '@/features/orders/api';
import { useAsync } from '@/features/useAsync';
import { supportApi, supportErrorMessage, TOPIC_LABEL, TOPIC_ORDER, validateNewCase, validateNewTopicCase, type SupportTopic } from '@/features/support/api';
import { AsyncView, Button, ErrorBanner, Field } from '@/components/ui';
import { Icon, Section, StackScreen, useAccountStyles } from '@/features/account/AccountUi';
import { MIN_TOUCH, space, type Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

const makeStyles = (_t: Theme) => StyleSheet.create({
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: MIN_TOUCH },
});

/** /support/new?orderId=... opens a case on an order, /support/new alone opens one on a topic (PERSONA-FIXES 11.2). */
export default function NewSupportCase() {
  const { orderId, topic } = useLocalSearchParams<{ orderId?: string; topic?: string }>();
  return orderId ? <NewOrderCase orderId={orderId} /> : <NewTopicCase initialTopic={TOPIC_ORDER.find((k) => k === topic) ?? null} />;
}

function NewTopicCase({ initialTopic }: { initialTopic: SupportTopic | null }) {
  const router = useRouter();
  const { t } = useT();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const [topic, setTopic] = useState<SupportTopic | null>(initialTopic);
  // z6: "Verilerimi iste" arrives with the KVKK topic; subject and message are written for the customer
  const [subject, setSubject] = useState(() => (initialTopic === 'PERSONAL_DATA' ? t(PERSONAL_DATA_SUBJECT) : ''));
  const [message, setMessage] = useState(() => (initialTopic === 'PERSONAL_DATA' ? t(PERSONAL_DATA_MESSAGE) : ''));
  const [errs, setErrs] = useState<{ topic: string | null; subject: string | null; message: string | null } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const v = validateNewTopicCase(topic, subject, message, t);
    setErrs(v);
    if (v.topic || v.subject || v.message || !topic) return;
    setBusy(true); setMsg(null);
    try {
      const c = await supportApi.open({ topic, subject: subject.trim(), message: message.trim() });
      router.replace(`/support/${c.id}?created=1` as Href);
    } catch (e) { setMsg(supportErrorMessage(e as Error & { status?: number; code?: string | null }, t)); }
    finally { setBusy(false); }
  }

  return (
    <StackScreen title={t('Yeni talep')}>
      <Section title={t('Konu')}>
        {TOPIC_ORDER.map((k) => {
          const selected = topic === k;
          return (
            <Pressable key={k} accessibilityRole="radio" accessibilityState={{ selected }}
              accessibilityLabel={t('Konu: {topic}', { topic: t(TOPIC_LABEL[k]) })} onPress={() => setTopic(k)}>
              <View style={s.itemRow}>
                <Icon name={selected ? 'radiobox-marked' : 'radiobox-blank'} tint={selected ? color.primary : color.outline} />
                <Text style={[type.bodyLg, { flex: 1, color: selected ? color.primary : color.onSurface }]}>{t(TOPIC_LABEL[k])}</Text>
              </View>
            </Pressable>
          );
        })}
      </Section>
      <ErrorBanner message={errs?.topic ?? null} />
      <Field label={t('Başlık')} value={subject} onChangeText={setSubject} autoCapitalize="sentences" maxLength={150} />
      <ErrorBanner message={errs?.subject ?? null} />
      <Field label={t('Mesaj')} value={message} onChangeText={setMessage} multiline autoCapitalize="sentences" />
      <ErrorBanner message={errs?.message ?? null} />
      <ErrorBanner message={msg} />
      <Button title={busy ? t('Gönderiliyor...') : t('Talebi gönder')} disabled={busy} onPress={submit} />
    </StackScreen>
  );
}

function NewOrderCase({ orderId }: { orderId: string }) {
  const router = useRouter();
  const { t } = useT();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const accountStyles = useAccountStyles();
  const order = useAsync(() => ordersApi.get(orderId), [orderId]);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [itemId, setItemId] = useState<string | null>(null);
  const [errs, setErrs] = useState<{ subject: string | null; message: string | null } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const v = validateNewCase(subject, message, t);
    setErrs(v);
    if (v.subject || v.message) return;
    setBusy(true); setMsg(null);
    try {
      const c = await supportApi.open({ orderId, ...(itemId ? { orderItemId: itemId } : {}), subject: subject.trim(), message: message.trim() });
      router.replace(`/support/${c.id}?created=1` as Href);
    } catch (e) { setMsg(supportErrorMessage(e as Error & { status?: number; code?: string | null }, t)); }
    finally { setBusy(false); }
  }

  return (
    <StackScreen title={t('Destek talebi')}>
      <AsyncView<Order> state={order} emptyText={t('Sipariş bulunamadı.')}>
        {(o) => (
          <>
            <Text style={accountStyles.meta}>{t('Sipariş #{orderNo}', { orderNo: o.id.slice(0, 8) })}</Text>
            {(o.items ?? []).length > 0 ? (
              <Section title={t('Hizmet (isteğe bağlı)')}>
                {(o.items ?? []).map((i) => {
                  const selected = itemId === i.id;
                  return (
                    <Pressable key={i.id} accessibilityRole="radio" accessibilityState={{ selected }}
                      accessibilityLabel={t('Kalem: {description}', { description: i.description })} onPress={() => setItemId(selected ? null : i.id)}>
                      <View style={s.itemRow}>
                        <Icon name={selected ? 'radiobox-marked' : 'radiobox-blank'} tint={selected ? color.primary : color.outline} />
                        <Text style={[type.bodyLg, { flex: 1, color: selected ? color.primary : color.onSurface }]}>{i.description}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </Section>
            ) : null}
            <Field label={t('Konu')} value={subject} onChangeText={setSubject} autoCapitalize="sentences" maxLength={150} />
            <ErrorBanner message={errs?.subject ?? null} />
            <Field label={t('Mesaj')} value={message} onChangeText={setMessage} multiline autoCapitalize="sentences" />
            <ErrorBanner message={errs?.message ?? null} />
            <ErrorBanner message={msg} />
            <Button title={busy ? t('Gönderiliyor...') : t('Talebi gönder')} disabled={busy} onPress={submit} />
          </>
        )}
      </AsyncView>
    </StackScreen>
  );
}
