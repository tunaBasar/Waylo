'use client';

/**
 * D118 package editor (contract section 6), shared by the partner and admin panels. Five sections, a live text
 * preview of what the customer will see (section 7 lines) and two buttons: save as draft and the second step
 * (partner: send for review, admin WAYLO: publish). validateRequest runs before every save.
 */
import { useEffect, useMemo, useState } from 'react';
import { Button, Field, Section, inputClass } from '@/components/panel';
import { PackageCard } from '@/components/packages/PackageCard';
import {
  CAR_CATEGORIES, CAR_CATEGORY_TEXT, PACKAGE_ANY_CATEGORY_OPTION, PACKAGE_ANY_ROOM_OPTION, PACKAGE_PRICE_NOTE,
  TRANSPORT_MODE_TEXT, creatorText, includedLines, nightsText, validateRequest,
  type CuratedPackageRequest, type PackageOwnerType, type PackageTransportMode,
} from '@/lib/curated-packages';
import { packageLookupApi, panelErrorText, type PanelHotel, type PanelRoomType } from '@/lib/curated-packages-panel';
import { EMPTY_PACKAGE_FORM, cardFrom, hotelsOwnFirst, previewFrom, requestFrom, uniqueCities, type PackageForm } from './package-form';

const MODES: PackageTransportMode[] = ['FLIGHT', 'BUS', 'NONE'];
const NIGHTS = Array.from({ length: 21 }, (_, i) => i + 1);

export function PackageEditor({ initial, packageId, ownHotels = [], owner, readOnly, saveLabel = 'Taslağı kaydet', nextLabel, onSave }: {
  initial?: PackageForm;
  /** Id of the saved package (card preview only). */
  packageId?: string;
  /** HOTEL organizations: their own hotels, offered first. */
  ownHotels?: PanelHotel[];
  owner: { ownerType: PackageOwnerType; creatorName: string };
  readOnly?: boolean;
  saveLabel?: string;
  /** Second button ("İncelemeye gönder" or "Yayınla"); hidden when absent. */
  nextLabel?: string;
  /** Saves; `next` = also run the second step. Throws on failure. */
  onSave: (req: CuratedPackageRequest, next: boolean) => Promise<void>;
}) {
  const [f, setF] = useState<PackageForm>(initial ?? EMPTY_PACKAGE_FORM);
  const set = (patch: Partial<PackageForm>) => setF(prev => ({ ...prev, ...patch }));
  const [found, setFound] = useState<PanelHotel[]>([]);
  const [searching, setSearching] = useState(false);
  // Lookups are stored with the input they answer, so a stale answer is never shown (no setState in effect bodies).
  const [roomsFor, setRoomsFor] = useState<{ key: string; list: PanelRoomType[] }>({ key: '', list: [] });
  const [branchesFor, setBranchesFor] = useState<{ key: string; list: Array<{ id: string; name: string }> }>({ key: '', list: [] });
  const [originsFor, setOriginsFor] = useState<{ key: string; list: string[] }>({ key: '', list: [] });
  const [problem, setProblem] = useState<{ field: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const hotels = useMemo(() => hotelsOwnFirst(ownHotels, found), [ownHotels, found]);

  // Room types and car branches follow the chosen hotel and its city.
  const branchKey = f.hotelId && f.city.trim().length >= 2 ? f.city.trim() : '';
  const originQ = f.transportMode !== 'NONE' && !readOnly && f.originCity.trim().length >= 2 ? f.originCity.trim() : '';
  const originKey = originQ ? `${f.transportMode}:${originQ}` : '';
  const rooms = f.hotelId && roomsFor.key === f.hotelId ? roomsFor.list : [];
  const branches = branchKey && branchesFor.key === branchKey ? branchesFor.list : [];
  const origins = originKey && originsFor.key === originKey ? originsFor.list : [];

  useEffect(() => {
    const key = f.hotelId;
    if (!key) return;
    let off = false;
    packageLookupApi.roomTypes(key)
      .then(r => { if (!off) setRoomsFor({ key, list: (r.data ?? []).filter(t => !t.status || t.status === 'ACTIVE') }); })
      .catch(() => { if (!off) setRoomsFor({ key, list: [] }); });
    return () => { off = true; };
  }, [f.hotelId]);

  useEffect(() => {
    if (!branchKey) return;
    let off = false;
    packageLookupApi.branches(branchKey)
      .then(r => { if (!off) setBranchesFor({ key: branchKey, list: r.data ?? [] }); })
      .catch(() => { if (!off) setBranchesFor({ key: branchKey, list: [] }); });
    return () => { off = true; };
  }, [branchKey]);

  // Kalkış şehri suggestions from airports (Uçak) or bus terminals (Otobüs), debounced.
  useEffect(() => {
    if (!originKey) return;
    let off = false;
    const flight = originKey.startsWith('FLIGHT:');
    const t = setTimeout(() => {
      const call = flight
        ? packageLookupApi.airports(originQ).then(r => (r.data ?? []).map(a => a.city))
        : packageLookupApi.terminals(originQ).then(r => (r.data ?? []).map(a => a.city));
      call.then(c => { if (!off) setOriginsFor({ key: originKey, list: uniqueCities(c) }); })
        .catch(() => { if (!off) setOriginsFor({ key: originKey, list: [] }); });
    }, 250);
    return () => { off = true; clearTimeout(t); };
  }, [originKey, originQ]);

  async function searchHotels() {
    if (f.city.trim().length < 2) { setProblem({ field: 'city', text: 'Şehir adını yazın.' }); return; }
    setSearching(true);
    setError(null);
    try {
      const r = await packageLookupApi.hotels(f.city);
      setFound(r.data ?? []);
    } catch (e) {
      setError(panelErrorText(e, 'Oteller yüklenemedi.'));
    } finally {
      setSearching(false);
    }
  }

  function pickHotel(id: string) {
    const h = hotels.find(x => x.id === id);
    set({
      hotelId: id, hotelName: h?.name ?? '', hotelStars: h?.starRating ?? null, city: h?.city ?? f.city,
      hotelCoverMediaId: h?.coverMediaId ?? null, hotelCoverCredit: h?.coverCredit ?? null,
      roomTypeId: '', roomTypeName: '', carBranchId: '', carBranchName: '', carCategory: '',
    });
  }

  async function save(next: boolean) {
    const req = requestFrom(f);
    const bad = validateRequest(req, f.city);
    setProblem(bad);
    setError(null);
    if (bad) return;
    setBusy(true);
    try {
      await onSave(req, next);
    } catch (e) {
      setError(panelErrorText(e, 'Paket kaydedilemedi.'));
    } finally {
      setBusy(false);
    }
  }

  const err = (field: string) => (problem?.field === field ? problem.text : null);
  const preview = previewFrom(f);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <fieldset disabled={readOnly || busy} className="min-w-0 space-y-6">
        <Section title="Paket bilgileri">
          <div className="space-y-4">
            <Field label="Başlık" hint="5 ile 80 karakter." error={err('title')}>
              <input className={inputClass} maxLength={80} value={f.title} onChange={e => set({ title: e.target.value })} />
            </Field>
            <Field label="Kısa açıklama" hint="10 ile 200 karakter." error={err('summary')}>
              <input className={inputClass} maxLength={200} value={f.summary} onChange={e => set({ summary: e.target.value })} />
            </Field>
            <Field label="Açıklama" hint="İsteğe bağlı, en fazla 2000 karakter." error={err('description')}>
              <textarea className={inputClass} rows={4} maxLength={2000} value={f.description} onChange={e => set({ description: e.target.value })} />
            </Field>
          </div>
        </Section>

        <Section title="Otel">
          <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[12rem] flex-1">
                <Field label="Şehir" error={err('city')}>
                  <input className={inputClass} value={f.city} onChange={e => set({ city: e.target.value })}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void searchHotels(); } }} />
                </Field>
              </div>
              <Button type="button" variant="secondary" icon="search" disabled={searching} onClick={() => void searchHotels()}>
                {searching ? 'Aranıyor' : 'Otelleri ara'}
              </Button>
            </div>
            <Field label="Otel" error={err('hotelId')}
              hint={hotels.length === 0 && !f.hotelId ? 'Şehri yazıp otelleri arayın.' : undefined}>
              <select className={inputClass} value={f.hotelId} onChange={e => pickHotel(e.target.value)}>
                <option value="">Otel seçin</option>
                {f.hotelId && !hotels.some(h => h.id === f.hotelId) && <option value={f.hotelId}>{f.hotelName}</option>}
                {hotels.map(h => <option key={h.id} value={h.id}>{h.name} · {h.city}</option>)}
              </select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Oda tipi" error={err('roomTypeId')}>
                <select className={inputClass} value={f.roomTypeId} disabled={!f.hotelId}
                  onChange={e => set({ roomTypeId: e.target.value, roomTypeName: rooms.find(r => r.id === e.target.value)?.name ?? '' })}>
                  <option value="">{PACKAGE_ANY_ROOM_OPTION}</option>
                  {f.roomTypeId && !rooms.some(r => r.id === f.roomTypeId) && <option value={f.roomTypeId}>{f.roomTypeName}</option>}
                  {rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </Field>
              <Field label="Gece sayısı" error={err('nights')}>
                <select className={inputClass} value={f.nights} onChange={e => set({ nights: Number(e.target.value) })}>
                  {NIGHTS.map(n => <option key={n} value={n}>{nightsText(n)}</option>)}
                </select>
              </Field>
            </div>
          </div>
        </Section>

        <Section title="Ulaşım">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Ulaşım" error={err('transportMode')}>
              <select className={inputClass} value={f.transportMode}
                onChange={e => set({ transportMode: e.target.value as PackageTransportMode })}>
                {MODES.map(m => <option key={m} value={m}>{TRANSPORT_MODE_TEXT[m]}</option>)}
              </select>
            </Field>
            {f.transportMode !== 'NONE' && (
              <Field label="Kalkış şehri" hint="Otelin şehrinden farklı olmalı." error={err('originCity')}>
                <input className={inputClass} list="package-origin-cities" maxLength={80} autoComplete="off"
                  value={f.originCity} onChange={e => set({ originCity: e.target.value })} />
              </Field>
            )}
            <datalist id="package-origin-cities">
              {origins.map(c => <option key={c} value={c} />)}
            </datalist>
          </div>
        </Section>

        <Section title="Araç" description="İsteğe bağlı. Otelin şehrindeki bir şube.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Şube" error={err('carBranchId')}
              hint={f.hotelId && branches.length === 0 ? 'Bu şehirde araç şubesi bulunamadı.' : undefined}>
              <select className={inputClass} value={f.carBranchId} disabled={!f.hotelId}
                onChange={e => set({ carBranchId: e.target.value, carBranchName: branches.find(b => b.id === e.target.value)?.name ?? '', ...(e.target.value ? {} : { carCategory: '' }) })}>
                <option value="">Araç yok</option>
                {f.carBranchId && !branches.some(b => b.id === f.carBranchId) && <option value={f.carBranchId}>{f.carBranchName}</option>}
                {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </Field>
            <Field label="Araç sınıfı" error={err('carCategory')}>
              <select className={inputClass} value={f.carCategory} disabled={!f.carBranchId} onChange={e => set({ carCategory: e.target.value })}>
                <option value="">{PACKAGE_ANY_CATEGORY_OPTION}</option>
                {CAR_CATEGORIES.map(c => <option key={c} value={c}>{CAR_CATEGORY_TEXT[c]}</option>)}
              </select>
            </Field>
          </div>
        </Section>

        <Section title="Satış dönemi" description="İsteğe bağlı. Boş bırakırsanız paket süresiz satılır.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="İlk giriş tarihi" error={err('startFrom')}>
              <input type="date" className={inputClass} value={f.startFrom} onChange={e => set({ startFrom: e.target.value })} />
            </Field>
            <Field label="Son giriş tarihi" error={err('startTo')}>
              <input type="date" className={inputClass} value={f.startTo} min={f.startFrom || undefined} onChange={e => set({ startTo: e.target.value })} />
            </Field>
          </div>
        </Section>

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl bg-error-container px-4 py-3 text-sm text-on-error-container">
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">error</span>
            <span>{error}</span>
          </div>
        )}
        {problem && !error && <p role="alert" className="text-sm text-error">{problem.text}</p>}

        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" icon="save" onClick={() => void save(false)}>{saveLabel}</Button>
            {nextLabel && <Button type="button" icon="send" onClick={() => void save(true)}>{nextLabel}</Button>}
          </div>
        )}
      </fieldset>

      <aside aria-label="Önizleme" className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <Section title="Müşteri kartı" description="Paketler listesinde görünecek kart.">
          {/* The real customer card; inert so the preview never navigates to a package page. */}
          <div inert data-testid="package-card-preview">
            <PackageCard pkg={cardFrom(f, owner, packageId)} />
          </div>
        </Section>
        <Section title="Müşterinin göreceği">
          <div className="space-y-3 text-sm">
            <p className="font-semibold text-on-surface">{f.title.trim() || 'Başlık'}</p>
            {f.summary.trim() && <p className="text-on-surface-variant">{f.summary.trim()}</p>}
            <p className="text-xs text-on-surface-variant">{creatorText(owner)}</p>
            <ul className="space-y-1 border-t border-outline-variant pt-3 text-on-surface">
              {includedLines(preview).map(l => <li key={l}>{l}</li>)}
            </ul>
            <p className="text-xs text-on-surface-variant">{PACKAGE_PRICE_NOTE}</p>
          </div>
        </Section>
      </aside>
    </div>
  );
}
