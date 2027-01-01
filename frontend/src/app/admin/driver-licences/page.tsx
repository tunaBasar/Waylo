'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, DataTable, EmptyState, LoadingRows, PageHeader, StatusChip, focusRing, inputClass, type Tone } from '@/components/panel';
import { DocumentPreviewDialog, ReasonDialog } from '@/components/admin/ReviewDialogs';
import { useUsers, userLabel } from '@/components/admin/useUsers';
import { decisionLine, matchesQuery } from '@/lib/admin-review';
import { FilterChips } from '@/components/admin/FilterChips';
import { useAuth } from '@/lib/auth';
import { useSingleFlight } from '@/lib/use-single-flight';
import { driverLicenceApi, sortLicencesForAdmin, statusLabel, type AdminDriverLicence } from '@/lib/licence';
import { countryName, formatIstanbul, licenceClassLabel, timeLeftText } from '@/lib/licence-wait';
import { firstUnticked, LICENCE_CHECK_MISSING_TEXT, licenceCheckRows, type LicenceCheckKey } from '@/lib/licence-check';

type Side = 'front' | 'back' | 'extra';
type LicenceTab = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL';
const LICENCE_TABS: LicenceTab[] = ['PENDING', 'APPROVED', 'REJECTED', 'ALL'];
const LICENCE_TAB_LABEL: Record<LicenceTab, string> = { PENDING: 'Bekleyen', APPROVED: 'Onaylı', REJECTED: 'Reddedilen', ALL: 'Tümü' };
const LICENCE_TAB_EMPTY: Record<LicenceTab, string> = {
  PENDING: 'Bekleyen ehliyet yok.', APPROVED: 'Onaylı ehliyet yok.', REJECTED: 'Reddedilen ehliyet yok.', ALL: 'Yüklenmiş ehliyet yok.',
};
const SIDE_LABEL: Record<Side, string> = { front: 'ön yüz', back: 'arka yüz', extra: 'tercüme veya uluslararası belge' };

function fmt(iso: string | null) {
  if (!iso) return '-';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${d}.${m}.${y}` : iso;
}

/** Fetches one licence image with the bearer token and shows it through an object URL. A click opens it large (5.5). */
function LicenceImage({ id, side, label, onOpen }: { id: string; side: Side; label: string; onOpen: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    let objectUrl: string | null = null;
    driverLicenceApi.adminFile(id, side)
      .then(blob => { if (!alive) return; objectUrl = URL.createObjectURL(blob); setUrl(objectUrl); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [id, side]);
  if (failed) return <p className="text-xs text-error">{label} yüklenemedi.</p>;
  if (!url) return <div aria-hidden="true" className="h-24 w-36 rounded-lg bg-surface-container animate-pulse motion-reduce:animate-none" />;
  return (
    <button type="button" onClick={onOpen} aria-label={`${label} büyüt`} className={`rounded-lg ${focusRing}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- blob URL of a private file */}
      <img src={url} alt={label} className="h-24 w-36 cursor-zoom-in rounded-lg border border-outline-variant bg-surface-container object-contain" />
    </button>
  );
}

const LICENCE_TONE: Record<string, Tone> = { PENDING: 'warning', APPROVED: 'success', REJECTED: 'error' };

export default function DriverLicencesPage() {
  const { user } = useAuth();
  const flight = useSingleFlight();
  const isAdmin = user?.role === 'ADMIN';
  const [items, setItems] = useState<AdminDriverLicence[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rejectFor, setRejectFor] = useState<{ licence: AdminDriverLicence; revoke: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  // w1-operasyon-3: per pending licence, which typed fields the employee compared with the picture
  const [ticks, setTicks] = useState<Record<string, Set<LicenceCheckKey>>>({});
  const [checkMsg, setCheckMsg] = useState<{ id: string; text: string } | null>(null);
  const tick = (id: string, key: LicenceCheckKey, on: boolean) => setTicks(o => {
    const next = new Set(o[id] ?? []);
    if (on) next.add(key); else next.delete(key);
    return { ...o, [id]: next };
  });
  const rowsOf = (l: AdminDriverLicence) => licenceCheckRows(l, iso => fmt(iso), countryName, licenceClassLabel);
  const [preview, setPreview] = useState<{ title: string; load: () => Promise<Blob>; licence: AdminDriverLicence } | null>(null);
  // DECISIONS-3112 2.5: '' all, TR, FOREIGN
  const [country, setCountry] = useState('');
  // w1-operasyon 01.01.2027: decided licences on their own tabs, search by name or e-mail
  const [tab, setTab] = useState<LicenceTab>('PENDING');
  const [query, setQuery] = useState('');
  const users = useUsers(items.flatMap(l => [l.userId, l.reviewedBy]));

  const load = useCallback(() => {
    driverLicenceApi.adminList(undefined, country || undefined)
      .then(res => setItems(sortLicencesForAdmin(res.data ?? [])))
      .catch(() => setError('Ehliyetler yüklenemedi.'))
      .finally(() => setLoading(false));
  }, [country]);

  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);

  async function approve(id: string, licenceClass?: string) {
    // the button stays pressable: a missing tick is named and its box gets the focus
    const missing = firstUnticked(ticks[id]);
    if (missing) {
      const row = rowsOf(items.find(x => x.id === id)!).find(x => x.key === missing)!;
      setCheckMsg({ id, text: LICENCE_CHECK_MISSING_TEXT.replace('{label}', row.label) });
      document.getElementById(`licence-check-${id}-${missing}`)?.focus();
      return;
    }
    setCheckMsg(null);
    await flight(`licence-approve:${id}`, async () => {
      setError('');
      try { await driverLicenceApi.approve(id, licenceClass); load(); }
      catch (e) { setError(e instanceof Error ? e.message : 'Ehliyet onaylanamadı.'); }
    });
  }

  async function reject(id: string, reason: string) {
    await flight(`licence-reject:${id}`, async () => {
      setError(''); setBusy(true);
      try { await driverLicenceApi.reject(id, reason); setRejectFor(null); load(); }
      catch (e) { setError(e instanceof Error ? e.message : 'Ehliyet reddedilemedi.'); }
      finally { setBusy(false); }
    });
  }

  function open(l: AdminDriverLicence, side: Side) {
    setPreview({ title: `${l.fullName}, ${SIDE_LABEL[side]}`, load: () => driverLicenceApi.adminFile(l.id, side), licence: l });
  }

  if (!isAdmin) {
    return (
      <div className="text-center py-12">
        <span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">lock</span>
        <p className="text-on-surface-variant text-sm">Bu sayfa yalnızca yöneticiler içindir</p>
      </div>
    );
  }

  /** The decision buttons of a row; inDialog closes the preview first (hog 01.01.2027). */
  function decide(l: AdminDriverLicence, inDialog = false) {
    const then = (f: () => void) => () => { if (inDialog) setPreview(null); f(); };
    // approving from the dialog keeps it open while a comparison tick is missing (the message shows beside the picture)
    const ok = (cls?: string) => () => { if (inDialog && !firstUnticked(ticks[l.id])) setPreview(null); void approve(l.id, cls); };
    if (l.status === 'APPROVED') {
      return <Button variant="secondary" icon="undo" onClick={then(() => setRejectFor({ licence: l, revoke: true }))}>Onayı geri al</Button>;
    }
    if (l.status !== 'PENDING') return null;
    return (
      <>
        {l.licenceClass === 'OTHER' ? (
          <>
            <Button icon="check" onClick={ok('B')}>B olarak onayla</Button>
            <Button icon="check" onClick={ok('BE')}>BE olarak onayla</Button>
          </>
        ) : <Button icon="check" onClick={ok()}>Onayla</Button>}
        <Button variant="danger" icon="close" onClick={then(() => setRejectFor({ licence: l, revoke: false }))}>Reddet</Button>
      </>
    );
  }

  const pending = items.filter(i => i.status === 'PENDING').length;
  const shown = items.filter(i => (tab === 'ALL' || i.status === tab) && matchesQuery(query, i.fullName, users[i.userId]?.email));

  return (
    <div className="space-y-space-md">
      <PageHeader title="Ehliyet Onayları" actions={<span className="bg-warning-container text-on-warning-container text-xs font-semibold px-2.5 py-0.5 rounded-full tabular-nums">{pending} bekleyen</span>} />
      {error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container" role="alert">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="licence-country" className="text-sm text-on-surface-variant">Ülke</label>
        <select id="licence-country" value={country} onChange={e => { setLoading(true); setCountry(e.target.value); }}
          className={`min-h-11 rounded-lg border border-outline-variant bg-surface px-3 text-sm text-on-surface ${focusRing}`}>
          <option value="">Tümü</option>
          <option value="TR">Türkiye</option>
          <option value="FOREIGN">Yurt dışı</option>
        </select>
        <input type="search" aria-label="Ad veya e-posta ile ara" placeholder="Ad veya e-posta ile ara" value={query}
          onChange={e => setQuery(e.target.value)} className={`${inputClass} min-h-11 max-w-xs`} />
      </div>
      <FilterChips label="Ehliyet durumu" options={LICENCE_TABS.map(t => ({ key: t, label: LICENCE_TAB_LABEL[t] }))} value={tab} onChange={setTab} />
      {loading ? (
        <LoadingRows />
      ) : (
        <DataTable<AdminDriverLicence>
          caption="Ehliyetler"
          rows={shown}
          rowKey={l => l.id}
          empty={<EmptyState bare icon="badge" title={query.trim() ? 'Aramaya uyan ehliyet yok.' : LICENCE_TAB_EMPTY[tab]} />}
          columns={[
            {
              key: 'name', header: 'Sürücü', primary: true,
              cell: l => (
                <span className="block">
                  <span className="block font-semibold">{l.fullName}</span>
                  <span className="block break-all text-xs font-normal text-on-surface-variant">Hesap: {users[l.userId]?.email ?? '-'}</span>
                </span>
              ),
            },
            {
              key: 'details', header: 'Ehliyet',
              cell: l => (
                <span className="block space-y-0.5 text-xs text-on-surface-variant">
                  <span className="block">Ülke: <span className="text-on-surface">{countryName(l.country)}</span> · Sınıf: <span className="text-on-surface">{licenceClassLabel(l.licenceClass)}</span> · Doğum: <span className="text-on-surface">{fmt(l.birthDate)}</span></span>
                  <span className="block">Veriliş: <span className="text-on-surface">{fmt(l.issueDate)}</span> · Geçerlilik: <span className="text-on-surface">{fmt(l.expiryDate)}</span></span>
                  <span className="block">Yüklenme: <span className="text-on-surface">{new Date(l.createdAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}</span></span>
                  {l.status === 'PENDING' && l.nearestDeadline && (
                    <span className="block font-medium text-on-surface" data-testid="licence-deadline">
                      Bekleyen kiralama: {l.waitingRentals ?? 1} · Son onay: {formatIstanbul(Date.parse(l.nearestDeadline))} ({timeLeftText(l.nearestDeadline)} kaldı)
                    </span>
                  )}
                  {l.status === 'REJECTED' && l.rejectReason && <span className="block text-error">Red nedeni: {l.rejectReason}</span>}
                  {(() => {
                    const line = decisionLine(l.status, l.reviewedAt, userLabel(users, l.reviewedBy));
                    return line ? <span className="block text-on-surface">{line}</span> : null;
                  })()}
                </span>
              ),
            },
            {
              key: 'images', header: 'Görseller',
              cell: l => (
                <span className="flex flex-wrap justify-end gap-2 md:justify-start">
                  <LicenceImage id={l.id} side="front" label="Ön yüz" onOpen={() => open(l, 'front')} />
                  <LicenceImage id={l.id} side="back" label="Arka yüz" onOpen={() => open(l, 'back')} />
                  {l.hasExtraFile && <LicenceImage id={l.id} side="extra" label="Tercüme veya uluslararası belge" onOpen={() => open(l, 'extra')} />}
                  {l.status === 'PENDING' && (
                    <fieldset className="w-full space-y-1 rounded-lg border border-outline-variant p-2 text-xs" data-testid="licence-check">
                      <legend className="px-1 font-semibold text-on-surface">Görselle karşılaştırın (formda yazan)</legend>
                      {rowsOf(l).map(row => (
                        <label key={row.key} className="flex min-h-11 items-center gap-2 text-on-surface">
                          <input id={`licence-check-${l.id}-${row.key}`} type="checkbox" checked={ticks[l.id]?.has(row.key) ?? false}
                            onChange={e => tick(l.id, row.key, e.target.checked)} />
                          <span>{row.label}: <span className="font-semibold">{row.value}</span></span>
                        </label>
                      ))}
                      {checkMsg?.id === l.id && <p role="alert" className="text-error">{checkMsg.text}</p>}
                    </fieldset>
                  )}
                </span>
              ),
            },
            { key: 'status', header: 'Durum', cell: l => <StatusChip tone={LICENCE_TONE[l.status] ?? 'neutral'}>{statusLabel(l.status)}</StatusChip> },
          ]}
          actions={l => l.status === 'PENDING' || l.status === 'APPROVED' ? (
            <div className="flex w-full flex-wrap gap-2 md:w-auto md:justify-end">{decide(l)}</div>
          ) : null}
        />
      )}
      {rejectFor && (
        <ReasonDialog
          title={rejectFor.revoke ? 'Onayı geri al' : 'Ehliyeti reddet'}
          text={rejectFor.revoke
            ? 'Ehliyet reddedilmiş sayılır. Sürücü yeni kiralama yapamaz, mevcut kiralamaları sürer.'
            : undefined}
          confirmLabel={rejectFor.revoke ? 'Onayı geri al' : 'Reddi gönder'}
          busy={busy}
          onClose={() => setRejectFor(null)}
          onConfirm={reason => void reject(rejectFor.licence.id, reason)}
        />
      )}
      {preview && <DocumentPreviewDialog title={preview.title} fileName="ehliyet.jpg" load={preview.load} onClose={() => setPreview(null)}
        facts={[
          { label: 'Ad soyad', value: preview.licence.fullName },
          // the same comparison ticks as in the row, next to the picture (w1-operasyon-3)
          ...rowsOf(preview.licence).map(row => ({
            label: row.label,
            value: preview.licence.status === 'PENDING' ? (
              <label className="flex min-h-11 items-center gap-2">
                {/* F5: the field in the name, the dt next to it is not its label */}
                <input type="checkbox" aria-label={`${row.label}: ${row.value}`} checked={ticks[preview.licence.id]?.has(row.key) ?? false}
                  onChange={e => tick(preview.licence.id, row.key, e.target.checked)} />
                <span>{row.value}</span>
              </label>
            ) : row.value,
          })),
          ...(checkMsg?.id === preview.licence.id ? [{ label: 'Eksik', value: <span role="alert" className="text-error">{checkMsg.text}</span> }] : []),
        ]}
        actions={decide(preview.licence, true)} />}
    </div>
  );
}
