import { useT } from '@/i18n/LanguageContext';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { api, ApiError, lostAnswer } from '@/api';
import { Button, ErrorBanner, Field, Muted } from '@/components/ui';
import { Section, SuccessNote } from '@/features/account/AccountUi';
import { space } from '@/theme/theme';
import { useTheme } from '@/theme/ThemeContext';
import { COMPANY_LABELS, LEGAL_COMPANY } from '@/features/legal/legalCompany';
import { GROUP_STEP_LABEL, formatDay, formatTry, type GroupOffer, type GroupRequest } from './groupRequest';
import {
  ASK_HINT, MESSAGE_KIND_LABEL, OFFER_BINDING_NOTE, PASSENGER_LIST_WHEN, PAYMENT_METHOD_LABEL, TO_BE_DECIDED, ageGroupsText,
  groupOfferPaths, institutionLines, sellerLines, termDay, type MessageKind,
} from './group-offer';

/**
 * COMPANY-CUSTOMERS-CONTRACT 1 app twin of the web offer page: everything the customer sent, the offer as a purchasing
 * file (seller, buyer, sums, hotel, transport, programme, terms), older versions and the questions box.
 */
export function RequestSentDetails({ r }: { r: GroupRequest }) {
  const { t } = useT();
  return (
    <>
      {r.rooms != null ? <Muted>{t('Oda: {count}', { count: r.rooms })}</Muted> : null}
      {r.ageGroups ? <Muted>{`${t('Yaş grupları')}: ${ageGroupsText(r.ageGroups, t)}`}</Muted> : null}
      {r.wheelchairUsers ? <Muted>{t('{count} tekerlekli sandalye kullanıcısı', { count: r.wheelchairUsers })}</Muted> : null}
      {r.specialNeeds ? <Muted>{`${t('Diğer ihtiyaçlar')}: ${r.specialNeeds}`}</Muted> : null}
      {r.budget ? <Muted>{`${t('Bütçe')}: ${r.budget}`}</Muted> : null}
      {r.note ? <Muted>{`${t('Not')}: ${r.note}`}</Muted> : null}
      {institutionLines(r.institution).map((l) => <Muted key={l.label}>{`${t('Kurum')}: ${t(l.label)}: ${l.value}`}</Muted>)}
      <Muted>{`${t('İletişim')}: ${r.contactName}, ${r.contactPhone}, ${r.contactEmail}`}</Muted>
    </>
  );
}

export function OfferPurchasingFile({ r, offer }: { r: GroupRequest; offer: GroupOffer }) {
  const { t, lang } = useT();
  const { color, type } = useTheme();
  const d = offer.details;
  const s = offer.sums;
  const seller = sellerLines(LEGAL_COMPANY, COMPANY_LABELS);
  const block = (title: string, v: string | null | undefined, withDay = false) => {
    if (!v) return null;
    // D152 (2): the real calendar day of a "30 gün öncesine kadar" sentence, counted from the departure day.
    const day = withDay ? termDay(v, r.startDate) : null;
    return <Muted key={title}>{`${t(title)}: ${v}${day ? ` (${t('{date} gün sonuna kadar', { date: formatDay(day, lang) })})` : ''}`}</Muted>;
  };
  return (
    <View style={{ gap: space.xs }}>
      {offer.versionNo ? <Muted>{t('Grup teklifi, sürüm {n}', { n: offer.versionNo })}</Muted> : null}
      <Muted>{`${t('Teklifi veren')}: ${seller.length ? seller.map((l) => `${l.label}: ${l.value}`).join(', ') : 'Waylo'}`}</Muted>
      <Muted>{`${t('Teklif verilen')}: ${[r.organizationName, ...institutionLines(r.institution).map((l) => `${t(l.label)}: ${l.value}`)].join(', ')}`}</Muted>
      {offer.lines.map((l) => (
        <Muted key={l.position}>{t('{description}: {count} x {price} (KDV %{rate} dahil) = {amount}', { description: l.description, count: l.quantity, price: formatTry(l.unitPrice, lang), rate: l.vatRate, amount: formatTry(l.amount, lang) })}
          {l.base != null && l.vat != null ? `\n${l.accommodationTax ? t('Matrah {base}, KDV {vat}, konaklama vergisi {tax}', { base: formatTry(l.base, lang), vat: formatTry(l.vat, lang), tax: formatTry(l.accommodationTax, lang) }) : t('Matrah {base}, KDV {vat}', { base: formatTry(l.base, lang), vat: formatTry(l.vat, lang) })}` : ''}</Muted>
      ))}
      {s ? (
        <>
          <Muted>{`${t('Matrah (vergiler hariç)')}: ${formatTry(s.base, lang)}`}</Muted>
          {s.vat.map((v) => <Muted key={v.rate}>{`${t('KDV {rate} (matrah {base})', { rate: `%${v.rate}`, base: formatTry(v.base, lang) })}: ${formatTry(v.amount, lang)}`}</Muted>)}
          {s.accommodationTax > 0 ? <Muted>{`${t('Konaklama vergisi')}: ${formatTry(s.accommodationTax, lang)}`}</Muted> : null}
        </>
      ) : null}
      <Text style={[type.titleMd, { color: color.onSurface }]}>{`${t('Toplam (vergiler dahil)')}: ${formatTry(offer.total, lang)}`}</Text>
      {s?.perPerson != null ? <Muted>{`${t('Kişi başı ({count} kişi)', { count: s.people })}: ${formatTry(s.perPerson, lang)}`}</Muted> : null}
      <Muted>{t('Son geçerlilik günü: {date}', { date: formatDay(offer.validUntil, lang) })}</Muted>
      {d ? (
        <>
          <Muted>{`${t('Otel')}: ${d.hotelName ? `${d.hotelName}${d.hotelStars ? `, ${t('{count} yıldız', { count: d.hotelStars })}` : ''}` : t(TO_BE_DECIDED)}`}</Muted>
          <Muted>{`${t('Ulaşım firması')}: ${d.transportCompany || t(TO_BE_DECIDED)}`}</Muted>
          {d.paymentMethods.length ? <Muted>{`${t('Ödeme yolu')}: ${d.paymentMethods.map((m) => t(PAYMENT_METHOD_LABEL[m])).join(', ')}`}</Muted> : null}
          {block('Waylo iletişim kişisi', d.contactPerson)}
          {block('Program', d.programme)}
          {block('Fiyata dahil olanlar', d.included)}
          {block('Fiyata dahil olmayanlar', d.excluded)}
          {block('İptal koşulları', d.cancellationTerms, true)}
          {block('Değişiklik koşulları', d.changeTerms)}
          {block('Ödeme ve vade', d.paymentTerms, true)}
          {block('Sözleşme ve imza', d.signing)}
        </>
      ) : null}
      {block('Koşullar', offer.conditions)}
      {offer.status === 'ACCEPTED' && (r.steps ?? []).length > 0 ? (
        <View style={{ gap: space.xs }} accessibilityLabel={t('Sonraki adımlar')}>
          <Muted>{t('Sonraki adımlar')}</Muted>
          {(r.steps ?? []).map((st) => {
            const when = st.done
              ? (st.at ? formatDay(st.at, lang) : st.key === 'PASSENGERS_COMPLETE' ? t('{count} kişi', { count: r.passengerCount }) : '')
              : st.key === 'PASSENGERS_COMPLETE' ? t('{done} / {people} kişi', { done: r.passengerCount, people: r.people ?? 0 }) : t('Bekliyor');
            return <Muted key={st.key}>{`${st.done ? '✓' : '○'} ${t(GROUP_STEP_LABEL[st.key])}${when ? `: ${when}` : ''}`}</Muted>;
          })}
        </View>
      ) : null}
      {(offer.status === 'SENT' && !offer.expired) || offer.status === 'ACCEPTED' ? <Muted>{t(OFFER_BINDING_NOTE)}</Muted> : null}
    </View>
  );
}

export function PreviousOffers({ r }: { r: GroupRequest }) {
  const { t, lang } = useT();
  if (!r.previousOffers?.length) return null;
  return (
    <Section title={t('Önceki sürümler ({count})', { count: r.previousOffers.length })}>
      {r.previousOffers.map((o) => (
        <View key={o.id} style={{ gap: space.xs }}>
          <Muted>{`${t('Sürüm {n}', { n: o.versionNo ?? 1 })}, ${formatDay(o.createdAt, lang)}`}</Muted>
          {o.lines.map((l) => <Muted key={l.position}>{`${l.description}: ${l.quantity} x ${formatTry(l.unitPrice, lang)} = ${formatTry(l.amount, lang)}`}</Muted>)}
          <Muted>{`${t('Toplam (vergiler dahil)')}: ${formatTry(o.total, lang)}`}</Muted>
        </View>
      ))}
    </Section>
  );
}

export function PassengerListWhen() {
  const { t } = useT();
  return <Muted>{t(PASSENGER_LIST_WHEN)}</Muted>;
}

/** "Soru sor", "Değişiklik iste" and the answer to "Teyit istenen"; the reply is the new request. */
export function GroupMessagesApp({ r, kinds, onSaved }: { r: GroupRequest; kinds: MessageKind[]; onSaved: (r: GroupRequest) => void }) {
  const { t, lang } = useT();
  const [kind, setKind] = useState<MessageKind>(kinds[0]);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const messages = r.messages ?? [];

  async function send() {
    const text = body.trim();
    if (text.length < 2 || text.length > 2000) { setMsg(t('Mesajınızı yazın (2 ile 2000 karakter).')); return; }
    setBusy(true); setMsg(null); setDone(false);
    try {
      onSaved(await api.post<GroupRequest>(groupOfferPaths.message(r.id), { kind, body: text, offerId: r.offer?.id ?? null }));
      setBody(''); setDone(true);
    } catch (e) {
      setMsg(lostAnswer(e) ? t('Bağlantı koptu, mesajın gidip gitmediğini görmek için sayfayı yenileyin.') : e instanceof ApiError ? t(e.message) : t('Mesaj gönderilemedi.'));
    } finally { setBusy(false); }
  }

  return (
    <Section title={t('Sorular ve yanıtlar')}>
      <Muted>{t(ASK_HINT)}</Muted>
      {messages.map((m) => (
        <Muted key={m.id}>{`${m.authorRole === 'OPERATIONS' ? t('Waylo operasyon') : t('Siz')}, ${t(MESSAGE_KIND_LABEL[m.kind])}${m.offerVersion ? `, ${t('sürüm {n}', { n: m.offerVersion })}` : ''}, ${formatDay(m.createdAt, lang)}: ${m.body}`}</Muted>
      ))}
      {messages.length > 0 && messages[messages.length - 1].kind === 'OPS_QUESTION' ? <Muted>{t('Operasyon ekibi sizden bir teyit bekliyor. Aşağıdan yanıtlayın.')}</Muted> : null}
      <View style={{ gap: space.sm }}>
        {kinds.map((k) => (
          <Button key={k} kind={kind === k ? 'primary' : 'secondary'} title={t(k === 'QUESTION' ? 'Soru sor' : k === 'CHANGE' ? 'Değişiklik iste' : 'Yanıtla')} onPress={() => setKind(k)} />
        ))}
      </View>
      <Field label={t('Mesaj')} value={body} onChangeText={setBody} multiline maxLength={2000} autoCapitalize="sentences" />
      <ErrorBanner message={msg} />
      {done ? <SuccessNote text={t('Mesajınız operasyon ekibine iletildi. Yanıtı bu sayfada görürsünüz.')} /> : null}
      <Button title={busy ? t('Gönderiliyor...') : t('Gönder')} disabled={busy} onPress={send} />
    </Section>
  );
}
