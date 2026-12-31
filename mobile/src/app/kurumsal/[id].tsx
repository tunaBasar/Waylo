import { useT } from '@/i18n/LanguageContext';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api, ApiError, lostAnswer, RELOADED_AFTER_DROP_TEXT } from '@/api';
import { AsyncView, Button, ErrorBanner, Field, Muted } from '@/components/ui';
import { StatusPill } from '@/components/StatusPill';
import { Section, StackScreen, SuccessNote } from '@/features/account/AccountUi';
import { useAsync } from '@/features/useAsync';
import { space } from '@/theme/theme';
import { useTheme } from '@/theme/ThemeContext';
import {
  GROUP_PAYMENT_NOTE, GROUP_SENT_TEXT, NEED_LABEL, PASSENGER_COLUMNS_TEXT, PASSENGER_LIST_NOTE, STATUS_LABEL, shownStatus, canAnswerOffer,
  canUploadPassengers, formatDay, formatTry, groupPaths, passengerLine, peopleText,
  type GroupRequest, type PassengerCheck, type PassengerView,
} from '@/features/group/groupRequest';

const TONE = { NEW: 'warning', IN_REVIEW: 'neutral', OFFERED: 'warning', ACCEPTED: 'success', DECLINED: 'neutral', EXPIRED: 'neutral', CLOSED: 'neutral' } as const;

/** DECISIONS-3112-CONTRACT 7.3/7.4 app: one group request, the offer with accept or decline, the passenger list (pasted rows). */
export default function GroupRequestScreen() {
  const { t, lang } = useT();
  const { id, sent } = useLocalSearchParams<{ id: string; sent?: string }>();
  const state = useAsync(() => api.get<GroupRequest>(groupPaths.one(id)), [id]);
  const [override, setOverride] = useState<GroupRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [askDecline, setAskDecline] = useState(false);

  async function answer(r: GroupRequest, accept: boolean) {
    if (!r.offer || busy) return;
    setBusy(true); setMsg(null);
    try {
      setOverride(await api.post<GroupRequest>(accept ? groupPaths.accept(id) : groupPaths.decline(id), { offerId: r.offer.id }));
      setAskDecline(false);
    } catch (e) {
      if (lostAnswer(e)) { setOverride(null); setAskDecline(false); state.reload(); setMsg(t(RELOADED_AFTER_DROP_TEXT)); return; }
      setMsg(e instanceof ApiError ? t(e.message) : t('Yanıtınız gönderilemedi.'));
      if (e instanceof ApiError && e.status === 409) state.reload();
    } finally { setBusy(false); }
  }

  return (
    <StackScreen title={t('Grup talebi')}>
      <AsyncView state={state} emptyText={t('Talep bulunamadı.')}>
        {(loaded) => {
          const r = override ?? loaded;
          return (
            <View style={{ gap: space.md }}>
              {sent === '1' && r.status === 'NEW' ? <SuccessNote text={t(GROUP_SENT_TEXT)} /> : null}
              <Section title={r.organizationName}>
                <StatusPill tone={TONE[shownStatus(r)]} text={t(STATUS_LABEL[shownStatus(r)])} />
                <Muted>{`${r.origin ? `${r.origin} - ` : ''}${r.destination}, ${formatDay(r.startDate, lang)} - ${formatDay(r.endDate, lang)}`}</Muted>
                <Muted>{`${peopleText(r, t)}, ${r.needs.map((n) => t(NEED_LABEL[n])).join(', ')}`}</Muted>
              </Section>
              {r.offer && r.offer.status !== 'SUPERSEDED' ? (
                <Section title={t('Teklif')}>
                  {r.offer.lines.map((l) => (
                    <Muted key={l.position}>{t('{description}: {count} x {price} (KDV %{rate} dahil) = {amount}', { description: l.description, count: l.quantity, price: formatTry(l.unitPrice, lang), rate: l.vatRate, amount: formatTry(l.amount, lang) })}</Muted>
                  ))}
                  <OfferTotal text={t('Toplam (KDV dahil): {amount}', { amount: formatTry(r.offer.total, lang) })} />
                  <Muted>{t('Son geçerlilik günü: {date}', { date: formatDay(r.offer.validUntil, lang) })}</Muted>
                  {r.offer.conditions ? <Muted>{t('Koşullar: {text}', { text: r.offer.conditions })}</Muted> : null}
                  <Muted>{t(GROUP_PAYMENT_NOTE)}</Muted>
                  {r.offer.expired && r.status === 'OFFERED' ? <Muted>{t('Teklifin geçerlilik süresi doldu. Yeni teklif için bizimle iletişime geçin.')}</Muted> : null}
                  {canAnswerOffer(r) && !askDecline ? (
                    <>
                      <Button title={t('Teklifi kabul et')} disabled={busy} onPress={() => answer(r, true)} />
                      <Button kind="secondary" title={t('Reddet')} disabled={busy} onPress={() => setAskDecline(true)} />
                    </>
                  ) : null}
                  {askDecline ? (
                    <>
                      <Muted>{t('Teklifi reddetmek istediğinize emin misiniz?')}</Muted>
                      <Button kind="danger" title={t('Evet, reddet')} disabled={busy} onPress={() => answer(r, false)} />
                      <Button kind="secondary" title={t('Vazgeç')} onPress={() => setAskDecline(false)} />
                    </>
                  ) : null}
                  {r.status === 'ACCEPTED' ? <SuccessNote text={t('Teklifi kabul ettiniz. Operasyon ekibimiz ödeme için sizinle iletişime geçecek.')} /> : null}
                  <ErrorBanner message={msg} />
                </Section>
              ) : (
                <Muted>{t('Operasyon ekibimiz talebinizi inceliyor. Teklif hazır olduğunda e-posta ile haber vereceğiz.')}</Muted>
              )}
              {canUploadPassengers(r) ? <Passengers id={id} /> : null}
            </View>
          );
        }}
      </AsyncView>
    </StackScreen>
  );
}

function OfferTotal({ text }: { text: string }) {
  const { color, type } = useTheme();
  return <Text style={[type.titleMd, { color: color.onSurface }]}>{text}</Text>;
}

function Passengers({ id }: { id: string }) {
  const { t } = useT();
  const list = useAsync(() => api.get<PassengerView[]>(groupPaths.passengers(id)), [id]);
  const [text, setText] = useState('');
  const [check, setCheck] = useState<PassengerCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function send(dryRun: boolean) {
    if (!text.trim()) { setMsg(t('Satırları başlık satırıyla birlikte yapıştırın.')); return; }
    setBusy(true); setMsg(null);
    try {
      const r = await api.post<PassengerCheck>(groupPaths.passengers(id), { text, dryRun });
      setCheck(r);
      if (r.saved) { setText(''); list.reload(); }
    } catch (e) { setMsg(e instanceof ApiError ? t(e.message) : t('Liste gönderilemedi.')); }
    finally { setBusy(false); }
  }

  const wrong = check ? check.rows.filter((x) => !x.ok) : [];
  return (
    <Section title={t('Yolcu listesi')}>
      <Muted>{t(PASSENGER_LIST_NOTE)}</Muted>
      <AsyncView state={list} emptyText={t('Henüz yolcu listesi yüklenmedi.')}>
        {(rows) => <View style={{ gap: space.xs }}>{rows.map((p) => <Muted key={p.position}>{`${p.position}. ${passengerLine(p, t)}`}</Muted>)}</View>}
      </AsyncView>
      <Muted>{t(PASSENGER_COLUMNS_TEXT)}</Muted>
      <Field label={t('Satırları yapıştırın')} value={text} onChangeText={(v) => { setText(v); setCheck(null); }} multiline autoCorrect={false} />
      {wrong.map((w) => <ErrorBanner key={w.line} message={t('{line}. satır: {errors}', { line: w.line, errors: w.errors.map((x) => t(x)).join(' ') })} />)}
      {check?.fileErrors.map((x) => <ErrorBanner key={x} message={t(x)} />)}
      {check && !check.saved && wrong.length === 0 && check.fileErrors.length === 0 ? <Muted>{t('{count} yolcu kontrol edildi, hata yok. Kaydedebilirsiniz.', { count: check.count })}</Muted> : null}
      {check?.saved ? <SuccessNote text={t('{count} yolcu kaydedildi.', { count: check.count })} /> : null}
      <ErrorBanner message={msg} />
      <Button kind="secondary" title={t('Kontrol et')} disabled={busy} onPress={() => send(true)} />
      <Button title={t('Listeyi kaydet')} disabled={busy} onPress={() => send(false)} />
    </Section>
  );
}
