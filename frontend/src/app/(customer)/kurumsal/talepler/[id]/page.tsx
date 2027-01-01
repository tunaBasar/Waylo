'use client';

import { useT } from '@/lib/i18n-context';
import { Fragment, Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { api, ApiError, connectionErrorText, RELOADED_AFTER_DROP_TEXT } from '@/lib/api';
import { StatusChip } from '@/components/partner/ui';
import { GroupOfferDocument, GROUP_OFFER_PRINT_CSS } from '@/components/group/GroupOfferDocument';
import { GroupMessages } from '@/components/group/GroupMessages';
import { ASK_HINT, PASSENGER_LIST_WHEN, ageGroupsText, groupOfferPaths, institutionLines } from '@/lib/group-offer';
import { PassengerListPanel } from '@/components/group/PassengerListPanel';
import {
  FLEX_LABEL, GROUP_PAYMENT_NOTE, GROUP_SENT_TEXT, NEED_LABEL, ORG_KIND_LABEL, STATUS_LABEL, shownStatus, STATUS_TONE, canAnswerOffer,
  canUploadPassengers, formatDay, formatTry, groupPaths, peopleText, type GroupOffer, type GroupRequest,
  MONEY_MISMATCH_QUESTION, MONEY_MISMATCH_TEXT, peopleMismatch, requestCode,
} from '@/lib/group-request';

/** DECISIONS-3112-CONTRACT 7.3/7.4: one group request of the customer, the printable offer, the answer and the passenger list. */
export default function GroupRequestPage() {
  return <Suspense fallback={null}><GroupRequestView /></Suspense>;
}

function GroupRequestView() {
  const { t, lang } = useT();
  const { id } = useParams<{ id: string }>();
  const sent = useSearchParams().get('gonderildi') === '1';
  const [r, setR] = useState<GroupRequest | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmDecline, setConfirmDecline] = useState(false);
  const [ask, setAsk] = useState<{ kind: 'QUESTION' | 'CHANGE'; n: number; body?: string }>({ kind: 'QUESTION', n: 0 });

  const load = useCallback(() =>
    api.get<GroupRequest>(groupPaths.one(id)).then(x => setR(x.data))
      .catch(e => setLoadError(e instanceof ApiError && e.status === 404 ? t('Bu talep hesabınızda bulunamadı.') : t('Talep yüklenemedi. Sayfayı yenileyin.'))), [id, t]);
  useEffect(() => { void load(); }, [load]);

  const answer = async (accept: boolean) => {
    if (!r?.offer || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      setR((await api.post<GroupRequest>(accept ? groupPaths.accept(id) : groupPaths.decline(id), { offerId: r.offer.id })).data);
      setConfirmDecline(false);
    } catch (e) {
      if (connectionErrorText(e)) { await load(); setConfirmDecline(false); setMsg(t(RELOADED_AFTER_DROP_TEXT)); return; }
      setMsg(e instanceof ApiError ? t(e.message) : t('Yanıtınız gönderilemedi. Bağlantınızı kontrol edip tekrar deneyin.'));
      if (e instanceof ApiError && e.status === 409) void load();
    } finally {
      setBusy(false);
    }
  };

  if (loadError) return <p role="alert" className="mx-auto max-w-3xl text-sm text-error">{loadError}</p>;
  if (!r) return <p role="status" className="mx-auto max-w-3xl text-sm text-on-surface-variant">{t('Yükleniyor...')}</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-space-md">
      <style>{GROUP_OFFER_PRINT_CSS}</style>
      <Link href="/kurumsal/talepler" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline">
        {t('Grup taleplerime dön')}
      </Link>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="break-words text-2xl font-semibold tracking-tight text-on-surface">
          {r.organizationName} <span className="font-mono text-base font-normal text-on-surface-variant" data-testid="request-code">{requestCode(r.id)}</span>
        </h2>
        <StatusChip tone={STATUS_TONE[shownStatus(r)]}>{t(STATUS_LABEL[shownStatus(r)])}</StatusChip>
      </header>
      {sent && r.status === 'NEW' && <p role="status" className="rounded-xl bg-surface-container p-3 text-sm text-on-surface" data-testid="group-sent">{t(GROUP_SENT_TEXT)}</p>}

      <dl className="grid grid-cols-1 gap-x-4 break-words [&_dd]:min-w-0 [&_dd]:whitespace-normal gap-y-2 rounded-xl border border-outline-variant/40 p-4 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-on-surface-variant">{t('Kurum türü')}</dt><dd>{t(ORG_KIND_LABEL[r.organizationKind])}</dd>
        <dt className="text-on-surface-variant">{t('İhtiyaç')}</dt><dd>{r.needs.map(n => t(NEED_LABEL[n])).join(', ')}</dd>
        <dt className="text-on-surface-variant">{t('Güzergâh')}</dt><dd>{r.origin ? `${r.origin} - ${r.destination}` : r.destination}</dd>
        <dt className="text-on-surface-variant">{t('Tarihler')}</dt><dd>{formatDay(r.startDate, lang)} - {formatDay(r.endDate, lang)}, {t(FLEX_LABEL[r.flexibility])}</dd>
        <dt className="text-on-surface-variant">{t('Kişiler')}</dt><dd>{peopleText(r, t)}{r.wheelchairUsers ? `, ${t('{count} tekerlekli sandalye kullanıcısı', { count: r.wheelchairUsers })}` : ''}</dd>
        {r.rooms != null && <><dt className="text-on-surface-variant">{t('Oda')}</dt><dd>{r.rooms}</dd></>}
        {r.ageGroups && <><dt className="text-on-surface-variant">{t('Yaş grupları')}</dt><dd>{ageGroupsText(r.ageGroups, t)}</dd></>}
        {r.ageGroups && r.childrenAges.length > 0 && <><dt className="text-on-surface-variant">{t('Çocukların yaşları')}</dt><dd>{r.childrenAges.join(', ')}</dd></>}
        {institutionLines(r.institution).map(l => <Fragment key={l.label}><dt className="text-on-surface-variant">{t('Kurum')}: {t(l.label)}</dt><dd>{l.value}</dd></Fragment>)}
        {r.specialNeeds && <><dt className="text-on-surface-variant">{t('Diğer ihtiyaçlar')}</dt><dd className="whitespace-pre-line">{r.specialNeeds}</dd></>}
        {r.budget && <><dt className="text-on-surface-variant">{t('Bütçe')}</dt><dd>{r.budget}</dd></>}
        {r.note && <><dt className="text-on-surface-variant">{t('Not')}</dt><dd className="whitespace-pre-line">{r.note}</dd></>}
        <dt className="text-on-surface-variant">{t('İletişim')}</dt><dd>{r.contactName}, {r.contactPhone}, {r.contactEmail}</dd>
      </dl>

      {!r.offer && (r.status === 'NEW' || r.status === 'IN_REVIEW') && (
        <p className="text-sm text-on-surface-variant">{t('Operasyon ekibimiz talebinizi inceliyor. Teklif hazır olduğunda e-posta ile haber vereceğiz.')}</p>
      )}

      {r.offer && r.offer.status !== 'SUPERSEDED' && (
        <section className="space-y-3" aria-label={t('Teklif')}>
          <GroupOfferDocument request={r} offer={r.offer} />
          {r.offer.expired && r.status === 'OFFERED' && (
            <p className="text-sm text-on-surface-variant" data-testid="offer-expired">{t('Teklifin geçerlilik süresi doldu. Yeni teklif için bizimle iletişime geçin.')}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => window.print()}
              className="min-h-11 rounded-xl border border-outline px-4 text-sm font-semibold text-on-surface hover:bg-surface-container active:bg-surface-container-high">
              {t('Teklifi yazdır')}
            </button>
            {canAnswerOffer(r) && !confirmDecline && (
              <>
                <button type="button" disabled={busy} onClick={() => void answer(true)} data-testid="offer-accept"
                  className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary active:opacity-90 disabled:opacity-50">
                  {t('Teklifi kabul et')}
                </button>
                <button type="button" onClick={() => setAsk(a => ({ kind: 'QUESTION', n: a.n + 1 }))} data-testid="offer-ask"
                  className="min-h-11 rounded-xl border border-outline px-4 text-sm font-semibold text-on-surface hover:bg-surface-container active:bg-surface-container-high">
                  {t('Soru sor')}
                </button>
                <button type="button" onClick={() => setAsk(a => ({ kind: 'CHANGE', n: a.n + 1 }))} data-testid="offer-change"
                  className="min-h-11 rounded-xl border border-outline px-4 text-sm font-semibold text-on-surface hover:bg-surface-container active:bg-surface-container-high">
                  {t('Değişiklik iste')}
                </button>
                <button type="button" disabled={busy} onClick={() => setConfirmDecline(true)} data-testid="offer-decline"
                  className="min-h-11 rounded-xl px-4 text-sm font-semibold text-error hover:bg-error-container active:bg-error-container">
                  {t('Reddet')}
                </button>
              </>
            )}
            {confirmDecline && (
              <span className="flex flex-wrap items-center gap-2 text-sm text-on-surface">
                {t('Teklifi reddetmek istediğinize emin misiniz?')}
                <button type="button" disabled={busy} onClick={() => void answer(false)} data-testid="offer-decline-confirm"
                  className="min-h-11 rounded-xl bg-error px-4 text-sm font-semibold text-on-error disabled:opacity-50">{t('Evet, reddet')}</button>
                <button type="button" onClick={() => setConfirmDecline(false)}
                  className="min-h-11 rounded-xl px-4 text-sm font-semibold text-primary hover:bg-surface-container">{t('Vazgeç')}</button>
              </span>
            )}
          </div>
          {r.status === 'ACCEPTED' && <p role="status" className="text-sm text-on-surface" data-testid="offer-accepted">{t('Teklifi kabul ettiniz.')} {t(GROUP_PAYMENT_NOTE)}</p>}
          {msg && <p role="alert" className="text-sm text-error">{msg}</p>}
        </section>
      )}

      {!!r.previousOffers?.length && (
        <details className="rounded-xl border border-outline-variant/40 p-4 text-sm" data-testid="previous-offers">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-on-surface">{t('Önceki sürümler ({count})', { count: r.previousOffers.length })}</summary>
          <div className="space-y-3 pt-2">{r.previousOffers.map(o => <PreviousOffer key={o.id} request={r} offer={o} />)}</div>
        </details>
      )}

      {r.status !== 'CLOSED' && (
        <GroupMessages key={ask.n} initialKind={ask.kind} initialBody={ask.body} autoFocus={ask.n > 0} messages={r.messages ?? []} path={groupOfferPaths.message(id)} offerId={r.offer?.id ?? null} onSaved={setR}
          kinds={canAnswerOffer(r) ? ['QUESTION', 'CHANGE', 'ANSWER'] : ['QUESTION', 'ANSWER']} hint={ASK_HINT} />
      )}
      {!canUploadPassengers(r) && r.status !== 'CLOSED' && r.status !== 'DECLINED' && (
        <p className="text-sm text-on-surface-variant" data-testid="passenger-when">{t(PASSENGER_LIST_WHEN)}</p>
      )}

      {canUploadPassengers(r) && (() => {
        const diff = peopleMismatch(r.people, r.passengerCount);
        return diff && (
          <div role="status" className="space-y-2 rounded-xl bg-surface-container p-3 text-sm text-on-surface" data-testid="people-mismatch">
            <p>{t(MONEY_MISMATCH_TEXT, diff)}</p>
            <button type="button" onClick={() => setAsk(a => ({ kind: 'QUESTION', n: a.n + 1, body: t(MONEY_MISMATCH_QUESTION, diff) }))}
              className="min-h-11 rounded-xl border border-outline px-4 text-sm font-semibold text-on-surface hover:bg-surface-container-high">
              {t("Waylo'ya yazın")}
            </button>
          </div>
        );
      })()}

      {canUploadPassengers(r) && (
        <PassengerListPanel path={groupPaths.passengers(id)} canUpload templatePath={groupPaths.template}
          importPath={groupPaths.travellerImport} onSaved={load}
          one={{ add: groupPaths.passengerOne(id), at: n => groupPaths.passengerAt(id, n), room: n => groupPaths.passengerRoom(id, n) }}
          printHref={kind => `/kurumsal/talepler/${encodeURIComponent(id)}/yazdir?tur=${kind === 'ROOMS' ? 'oda' : 'yolcu'}`} />
      )}
    </div>
  );
}

const OFFER_STATUS_LABEL: Record<GroupOffer['status'], string> = {
  SENT: 'Yanıt bekliyor', ACCEPTED: 'Kabul edildi', DECLINED: 'Reddedildi', EXPIRED: 'Süresi doldu', SUPERSEDED: 'Yerine yeni sürüm geldi',
};

/** An older version of the offer, readable but not answerable (COMPANY-CUSTOMERS-CONTRACT 1.4). */
function PreviousOffer({ request, offer }: { request: GroupRequest; offer: GroupOffer }) {
  const { t, lang } = useT();
  return (
    <section className="space-y-1 rounded-lg bg-surface-container-low p-3" aria-label={t('Sürüm {n}', { n: offer.versionNo ?? 1 })}>
      <p className="font-semibold text-on-surface">
        {t('Sürüm {n}', { n: offer.versionNo ?? 1 })}, {formatDay(offer.createdAt, lang)}, {t(OFFER_STATUS_LABEL[offer.status])}
      </p>
      <ul className="list-disc pl-5">
        {offer.lines.map(l => <li key={l.position}>{l.description}: {l.quantity} x {formatTry(l.unitPrice, lang)} = {formatTry(l.amount, lang)}</li>)}
      </ul>
      <p>{t('Toplam (vergiler dahil)')}: {formatTry(offer.total, lang)}{offer.sums?.perPerson != null ? `, ${t('kişi başı {amount}', { amount: formatTry(offer.sums.perPerson, lang) })}` : ''}</p>
      <p className="text-on-surface-variant">{t('Son geçerlilik günü: {date}', { date: formatDay(offer.validUntil, lang) })}, {request.organizationName}</p>
      {offer.conditions && <p className="whitespace-pre-line text-on-surface-variant">{offer.conditions}</p>}
    </section>
  );
}
