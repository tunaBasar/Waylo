'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, connectionErrorText } from '@/lib/api';
import { Button, DataTable, EmptyState, Field, LoadingRows, PageHeader, StatusChip, Toolbar, focusRing, inputClass } from '@/components/panel';
import { DateField } from '@/components/calendar/DateField';
import { GroupOfferDocument } from '@/components/group/GroupOfferDocument';
import { PassengerListPanel } from '@/components/group/PassengerListPanel';
import { AdminRequestExtras, OfferDetailsEditor, SellerWarning, SumsPreview } from '@/components/admin/GroupOfferAdmin';
import { GroupMessages } from '@/components/group/GroupMessages';
import { EMPTY_OFFER_DETAILS, groupOfferPaths, termDateWarnings, validateOfferDetails, type OfferDetailsDraft } from '@/lib/group-offer';
import { cn } from '@/lib/utils';
import { adminPage } from '@/lib/admin-paging';
import { MoreRows } from '@/components/admin/MoreRows';
import { useWaitingWork } from '@/components/admin/WaitingWork';
import {
  EMPTY_OFFER_LINE, FLEX_LABEL, NEED_LABEL, ORG_KIND_LABEL, STATUS_LABEL, shownStatus, STATUS_TONE, canUploadPassengers,
  formatDay, formatKurus, groupPaths, istanbulToday, peopleText, validateOffer,
  type GroupRequest, type GroupStatus, type OfferLineDraft,
} from '@/lib/group-request';

/**
 * DECISIONS-3112-CONTRACT 7.3 "Grup talepleri" (operations): list by state, review, internal note, offer with lines
 * (unit prices VAT included), close, and the passenger list with the full export. Nothing here charges money.
 */
export default function AdminGroupRequestsPage() {
  const [status, setStatus] = useState<GroupStatus | ''>('');
  const [rows, setRows] = useState<GroupRequest[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);

  const loadList = useCallback(() => {
    adminPage<GroupRequest>(groupPaths.adminList(status), 0)
      .then(r => { setRows(r.items); setTotal(r.total); setPage(0); setError(null); })
      .catch(e => setError(e instanceof ApiError ? e.message : 'Talepler yüklenemedi.'));
  }, [status]);
  useEffect(() => { loadList(); }, [loadList]);

  function loadMore() {
    setMore(true);
    adminPage<GroupRequest>(groupPaths.adminList(status), page + 1)
      .then(r => { setRows(prev => [...(prev ?? []), ...r.items.filter(x => !(prev ?? []).some(p => p.id === x.id))]); setTotal(r.total); setPage(page + 1); })
      .catch(e => setError(e instanceof ApiError ? e.message : 'Talepler yüklenemedi.'))
      .finally(() => setMore(false));
  }

  return (
    <div className="space-y-space-md">
      <PageHeader title="Grup talepleri" subtitle="Müşteri teklifi kabul edince ödeme alınmaz. Ödemeyi ve sonraki adımları müşteriyle siz ayarlarsınız." />
      <Toolbar>
        <Field label="Durum">
          <select className={inputClass} value={status} onChange={e => setStatus(e.target.value as GroupStatus | '')} data-testid="group-status-filter">
            <option value="">Tümü</option>
            {(Object.keys(STATUS_LABEL) as GroupStatus[]).map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </Field>
      </Toolbar>
      {error && <p role="alert" className="rounded-xl bg-error-container p-3 text-sm text-on-error-container">{error}</p>}
      {!rows && !error ? <LoadingRows /> : rows && (
        <DataTable<GroupRequest>
          caption="Grup talepleri"
          rows={rows}
          rowKey={r => r.id}
          empty={<EmptyState bare icon="groups" title="Talep bulunamadı." />}
          columns={[
            {
              key: 'org', header: 'Kurum', primary: true,
              cell: r => (
                <button type="button" onClick={() => setSelected(r.id)} aria-pressed={selected === r.id} data-testid="group-row"
                  className={cn('-mx-2 block min-h-11 rounded-lg px-2 py-1 text-left hover:bg-surface-container-low active:bg-surface-container', selected === r.id && 'bg-primary-container/60', focusRing)}>
                  <span className="block font-semibold text-on-surface">{r.organizationName}</span>
                  <span className="block text-sm text-on-surface-variant">{ORG_KIND_LABEL[r.organizationKind]}, {r.needs.map(n => NEED_LABEL[n]).join(', ')}</span>
                </button>
              ),
            },
            { key: 'trip', header: 'Seyahat', cell: r => <span className="text-sm">{r.destination}, {formatDay(r.startDate)} - {formatDay(r.endDate)}</span> },
            { key: 'people', header: 'Kişi', cell: r => <span className="text-sm">{peopleText(r)}</span> },
            { key: 'status', header: 'Durum', cell: r => <StatusChip tone={STATUS_TONE[shownStatus(r)]}>{STATUS_LABEL[shownStatus(r)]}</StatusChip> },
            { key: 'created', header: 'Geliş', cell: r => <span className="num text-sm">{formatDay(r.createdAt)}</span> },
          ]}
        />
      )}
      {rows && rows.length > 0 && <MoreRows shown={rows.length} total={total} noun="talep" busy={more} onMore={loadMore} />}
      {selected && <GroupRequestDetail key={selected} id={selected} onChanged={loadList} />}
    </div>
  );
}

function GroupRequestDetail({ id, onChanged }: { id: string; onChanged: () => void }) {
  const { reload: refresh } = useWaitingWork();
  const [r, setR] = useState<GroupRequest | null>(null);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<OfferLineDraft[]>([{ ...EMPTY_OFFER_LINE }]);
  const [validUntil, setValidUntil] = useState('');
  const [conditions, setConditions] = useState('');
  const [details, setDetails] = useState<OfferDetailsDraft>({ ...EMPTY_OFFER_DETAILS });
  const [datesConfirmed, setDatesConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const today = istanbulToday();

  useEffect(() => {
    let alive = true;
    api.get<GroupRequest>(groupPaths.adminOne(id)).then(x => { if (alive) { setR(x.data); setNote(x.data.internalNote ?? ''); } })
      .catch(e => { if (alive) setMsg(e instanceof ApiError ? e.message : 'Talep yüklenemedi.'); });
    return () => { alive = false; };
  }, [id]);

  const act = async (fn: () => Promise<{ data: GroupRequest }>, done: string) => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    setInfo(null);
    try {
      const x = (await fn()).data;
      setR(x);
      setInfo(done);
      onChanged();
      refresh();
    } catch (e) {
      if (connectionErrorText(e)) {
        // The answer was lost, not necessarily the action: show what is really stored before saying anything.
        const fresh = await api.get<GroupRequest>(groupPaths.adminOne(id)).then(x => x.data).catch(() => null);
        if (fresh) { setR(fresh); onChanged(); refresh(); }
        setMsg(fresh
          ? `Bağlantı koptu, yanıt gelmedi. Talebi yeniden yükledik: durum "${STATUS_LABEL[fresh.status]}"${fresh.offer ? `, kayıtlı teklif ${fresh.offer.status === 'SENT' ? 'müşteriye gönderildi' : 'var'}` : ', kayıtlı teklif yok'}. Gerekirse yeniden deneyin.`
          : 'Bağlantı koptu, yanıt gelmedi. Talep de yüklenemedi: sayfayı yenileyip teklifin gidip gitmediğine bakın.');
      } else setMsg(e instanceof ApiError ? e.message : 'İşlem yapılamadı.');
    } finally {
      setBusy(false);
    }
  };

  const sendOffer = () => {
    const { body, error } = validateOffer(lines, validUntil, conditions, today);
    const more = validateOfferDetails(details);
    if (!body || !more.body) { setMsg(error ?? more.error); return; }
    if (r && Object.keys(termDateWarnings(details, r.startDate, validUntil, today)).length && !datesConfirmed) {
      setMsg('İptal ya da kapora tarihinde uyarı var: cümleyi değiştirin ya da uyarıları gördüğünüzü onaylayın.');
      return;
    }
    void act(() => api.post<GroupRequest>(groupPaths.adminOffer(id), { ...body, details: more.body }), 'Teklif gönderildi, müşteriye teklifin kendisiyle e-posta gidecek.');
  };

  const setLine = (i: number, k: keyof OfferLineDraft, v: string) => setLines(ls => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));

  if (!r) return msg ? <p role="alert" className="text-sm text-error">{msg}</p> : <LoadingRows rows={2} />;
  const closed = r.status === 'CLOSED';
  const canOffer = r.status !== 'ACCEPTED' && !closed;

  return (
    <section className="space-y-4 rounded-xl border border-outline-variant/60 p-4" aria-label="Talep ayrıntısı" data-testid="group-detail">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold text-on-surface">{r.organizationName}</h3>
        <StatusChip tone={STATUS_TONE[shownStatus(r)]}>{STATUS_LABEL[shownStatus(r)]}</StatusChip>
      </header>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-on-surface-variant">Güzergâh</dt><dd>{r.origin ? `${r.origin} - ${r.destination}` : r.destination}</dd>
        <dt className="text-on-surface-variant">Tarihler</dt><dd>{formatDay(r.startDate)} - {formatDay(r.endDate)}, {FLEX_LABEL[r.flexibility]}</dd>
        <dt className="text-on-surface-variant">Kişiler</dt><dd>{peopleText(r)}, tekerlekli sandalye: {r.wheelchairUsers}{r.rooms ? `, ${r.rooms} oda` : ''}</dd>
        {r.specialNeeds && <><dt className="text-on-surface-variant">Diğer ihtiyaçlar</dt><dd className="whitespace-pre-line">{r.specialNeeds}</dd></>}
        {r.budget && <><dt className="text-on-surface-variant">Bütçe</dt><dd>{r.budget}</dd></>}
        {r.note && <><dt className="text-on-surface-variant">Müşteri notu</dt><dd className="whitespace-pre-line">{r.note}</dd></>}
        <dt className="text-on-surface-variant">İletişim</dt><dd>{r.contactName}, {r.contactPhone}, {r.contactEmail}</dd>
        <AdminRequestExtras r={r} />
      </dl>

      <div className="flex flex-wrap gap-2">
        {r.status === 'NEW' && <Button disabled={busy} onClick={() => void act(() => api.post<GroupRequest>(groupPaths.adminReview(id), {}), 'İncelemeye alındı.')}>İncelemeye al</Button>}
        {!closed && <Button variant="secondary" disabled={busy} onClick={() => void act(() => api.post<GroupRequest>(groupPaths.adminClose(id), {}), 'Talep kapatıldı.')}>Talebi kapat</Button>}
      </div>

      <Field label="İç not (müşteri görmez)">
        <textarea value={note} onChange={e => setNote(e.target.value)} rows={3} maxLength={4000} className={inputClass} data-testid="group-note" />
      </Field>
      <Button variant="secondary" disabled={busy} onClick={() => void act(() => api.put<GroupRequest>(groupPaths.adminNote(id), { internalNote: note }), 'Not kaydedildi.')}>Notu kaydet</Button>

      {r.offer && r.offer.expired && r.status === 'OFFERED' && (
        <p role="status" className="rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container" data-testid="ops-offer-expired">
          Bu teklifin süresi doldu, müşteri artık kabul edemez. Gerekirse yeni teklif gönderin.
        </p>
      )}
      {r.offer && r.offer.status === 'DECLINED' && (
        <p role="status" className="rounded-lg bg-surface-container px-3 py-2 text-sm text-on-surface" data-testid="ops-offer-declined">
          Müşteri bu teklifi reddetti. İsterseniz yeni teklif gönderin ya da talebi kapatın.
        </p>
      )}
      {r.offer && r.offer.status !== 'SUPERSEDED' && <GroupOfferDocument request={r} offer={r.offer} busy={busy}
        onTick={(k, done) => void act(() => api.put<GroupRequest>(groupPaths.adminStep(id, k), { done }), done ? 'Adım işaretlendi, müşteriye e-posta gidecek.' : 'Adımın işareti kaldırıldı.')} />}
      {!!r.previousOffers?.length && <p className="text-sm text-on-surface-variant">Önceki sürümler: {r.previousOffers.map(o => `sürüm ${o.versionNo ?? 1} (${formatKurus(Math.round(o.total * 100))}, ${o.status})`).join('; ')}</p>}
      {r.waitingForUs && <p role="status" className="rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container">Müşteri yanıt bekliyor: yanıtlayın ya da yeni teklif sürümü gönderin.</p>}
      {!closed && <GroupMessages operations messages={r.messages ?? []} path={groupOfferPaths.adminMessage(id)} kinds={['ANSWER', 'OPS_QUESTION']}
        onSaved={x => { setR(x); onChanged(); refresh(); }} />}

      {canOffer && (
        <fieldset className="space-y-3 rounded-xl bg-surface-container p-3" data-testid="offer-editor">
          <legend className="px-1 text-base font-semibold text-on-surface">{r.offer ? 'Yeni teklif sürümü gönder (öncekinin yerine geçer, eskisi okunur kalır)' : 'Teklif hazırla'}</legend>
          <SellerWarning />
          {lines.map((l, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[minmax(12rem,1fr)_5.5rem_11rem_5.5rem_7rem_auto] sm:items-end">
              <Field label={`${i + 1}. satır açıklama`}><input value={l.description} onChange={e => setLine(i, 'description', e.target.value)} maxLength={300} className={inputClass} /></Field>
              <Field label="Adet"><input value={l.quantity} onChange={e => setLine(i, 'quantity', e.target.value)} inputMode="numeric" className={inputClass} /></Field>
              <Field label="Birim fiyat (KDV dahil)"><input value={l.unitPrice} onChange={e => setLine(i, 'unitPrice', e.target.value)} inputMode="decimal" className={inputClass} /></Field>
              <Field label="KDV %"><input value={l.vatRate} onChange={e => setLine(i, 'vatRate', e.target.value)} inputMode="decimal" className={inputClass} /></Field>
              <Field label="Konaklama vergisi %"><input value={l.accommodationTaxRate ?? ''} onChange={e => setLine(i, 'accommodationTaxRate', e.target.value)} inputMode="decimal" placeholder="0" className={inputClass} /></Field>
              <Button variant="secondary" disabled={lines.length === 1} onClick={() => setLines(ls => ls.filter((_, j) => j !== i))} aria-label={`${i + 1}. satırı sil`}>Sil</Button>
            </div>
          ))}
          <Button variant="secondary" disabled={lines.length >= 50} onClick={() => setLines(ls => [...ls, { ...EMPTY_OFFER_LINE }])}>Satır ekle</Button>
          <SumsPreview lines={lines} people={r.people ?? 0} />
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Son geçerlilik günü">
              <DateField kind="travel" value={validUntil} onChange={v => { setValidUntil(v); setDatesConfirmed(false); }} min={today} ariaLabel="Son geçerlilik günü" />
            </Field>
          </div>
          <OfferDetailsEditor d={details} onChange={x => { setDetails(x); setDatesConfirmed(false); }}
            stay={{ city: r.destination, checkIn: r.startDate, checkOut: r.endDate, rooms: r.rooms ?? 1, adults: r.people ?? r.adults }}
            warnings={termDateWarnings(details, r.startDate, validUntil, today)} confirmed={datesConfirmed} onConfirm={setDatesConfirmed} />
          <Field label="Diğer koşullar">
            <textarea value={conditions} onChange={e => setConditions(e.target.value)} rows={3} maxLength={4000} className={inputClass} />
          </Field>
          <Button disabled={busy} onClick={sendOffer} data-testid="offer-send">Teklifi gönder</Button>
        </fieldset>
      )}

      {msg && <p role="alert" className="text-sm text-error">{msg}</p>}
      {info && <p role="status" className="text-sm text-on-surface-variant">{info}</p>}

      {(canUploadPassengers(r) || r.passengerCount > 0) && (
        <PassengerListPanel path={groupPaths.adminPassengers(id)} canUpload={canUploadPassengers(r)} exportPath={groupPaths.adminExport(id)}
          printHref={kind => `/admin/group-requests/yazdir?id=${encodeURIComponent(id)}&tur=${kind === 'ROOMS' ? 'oda' : 'yolcu'}`} />
      )}
    </section>
  );
}
