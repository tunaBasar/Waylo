'use client';

import { nightlyForText } from '@/lib/rooms';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { creditText } from '@/lib/hotel-media';
import { FACT_ICON, nightlyText, photoStrip, type FactTile } from '@/lib/hotel-detail';
import { useT } from '@/lib/i18n-context';
import { ApproxForeign } from '@/components/i18n/ForeignPrice';

/** An approved public hotel photo (GET /api/hotels/{id}/media). */
export interface HotelPhoto { id: string; caption: string | null; sortOrder: number; width: number; height: number; credit?: string | null }

const RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

/** White round 44 px button holder on a photo (readable on any photo). */
export function PhotoCircleButton({ label, icon, onClick }: { label: string; icon: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick}
      className={`flex h-11 w-11 items-center justify-center rounded-full bg-surface-container-lowest text-on-surface shadow-card transition hover:bg-surface-container-high active:scale-95 ${RING}`}>
      <span aria-hidden="true" className="material-symbols-outlined text-[24px]">{icon}</span>
    </button>
  );
}

function Img({ src, alt, className, eager }: { src: string; alt: string; className: string; eager?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} className={className} />;
}

/**
 * Desktop photo mosaic (from 1024 px): one large photo and up to four small ones, "+N" on the last.
 * Every tile opens the lightbox at that photo. The credit of the large photo sits on its scrim.
 */
export function PhotoMosaic({ photos, urlOf, hotelName, onOpen }: {
  photos: HotelPhoto[]; urlOf: (p: HotelPhoto) => string; hotelName: string; onOpen: (index: number) => void;
}) {
  const { t } = useT();
  if (photos.length === 0) return null;
  const { shown, more } = photoStrip(photos, 4);
  const first = photos[0];
  const credit = creditText(first.credit, t);
  const cols = shown.length === 0 ? 'grid-cols-1' : shown.length === 1 ? 'grid-cols-2' : 'grid-cols-4';
  return (
    <div className={`hidden h-[440px] gap-2 overflow-hidden rounded-photo lg:grid ${cols} grid-rows-2`} data-testid="hotel-photos">
      <button type="button" onClick={() => onOpen(0)} aria-label={first.caption
        ? t('Fotoğrafları açın, 1 / {count}, {caption}', { count: photos.length, caption: first.caption })
        : t('Fotoğrafları açın, 1 / {count}', { count: photos.length })}
        className={`group relative row-span-2 overflow-hidden bg-surface-container ${shown.length >= 2 ? 'col-span-2' : ''} ${RING} focus-visible:-outline-offset-4`}>
        <Img src={urlOf(first)} alt={first.caption ?? hotelName} eager
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02] group-active:scale-100 motion-reduce:transition-none" />
        {credit && (
          <span className="absolute bottom-0 left-0 max-w-full truncate rounded-tr-lg bg-photo-scrim px-3 py-1 text-xs text-on-photo" title={first.credit ?? undefined} data-testid="hotel-photo-credit">
            {credit}
          </span>
        )}
      </button>
      {shown.map((p, i) => {
        const index = i + 1;
        const last = i === shown.length - 1 && more > 0;
        const span = shown.length === 1 ? 'row-span-2' : shown.length === 3 && i === 2 ? 'col-span-2' : shown.length === 2 ? 'col-span-2' : '';
        return (
          <button key={p.id} type="button" onClick={() => onOpen(index)}
            aria-label={last ? t('Tüm fotoğraflar, {count} fotoğraf', { count: photos.length })
              : p.caption ? t('Fotoğrafı açın, {index} / {count}, {caption}', { index: index + 1, count: photos.length, caption: p.caption })
              : t('Fotoğrafı açın, {index} / {count}', { index: index + 1, count: photos.length })}
            className={`group relative overflow-hidden bg-surface-container ${span} ${RING} focus-visible:-outline-offset-4`}>
            <Img src={urlOf(p)} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04] motion-reduce:transition-none" />
            {last && (
              <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center bg-photo-scrim text-2xl font-bold text-on-photo">{`+${more}`}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Phone hero (below 1024 px): the app's full-bleed photo with back on the left, `actions` (share, favourite) on the
 * right, and the photo credit on a scrim. Tapping the photo opens the lightbox.
 */
export function PhoneHero({ photos, urlOf, hotelName, onBack, onOpen, actions }: {
  photos: HotelPhoto[]; urlOf: (p: HotelPhoto) => string; hotelName: string; onBack: () => void; onOpen: (index: number) => void; actions: ReactNode;
}) {
  const { t } = useT();
  const first = photos[0];
  const credit = creditText(first?.credit, t);
  return (
    <div className="relative left-1/2 -mt-4 h-[340px] w-screen -translate-x-1/2 overflow-hidden bg-surface-container lg:hidden" data-testid="hotel-hero">
      {first ? (
        <button type="button" onClick={() => onOpen(0)} aria-label={t('Fotoğrafları açın, {count} fotoğraf', { count: photos.length })}
          className={`absolute inset-0 h-full w-full ${RING} focus-visible:-outline-offset-4`}>
          <Img src={urlOf(first)} alt={first.caption ?? hotelName} eager className="h-full w-full object-cover" />
        </button>
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-surface-container-high">
          <span aria-hidden="true" className="material-symbols-outlined text-6xl text-outline">hotel</span>
        </div>
      )}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between bg-scrim-soft px-4 py-3">
        <div className="pointer-events-auto"><PhotoCircleButton label={t('Geri')} icon="arrow_back" onClick={onBack} /></div>
        <div className="pointer-events-auto flex items-start gap-2">{actions}</div>
      </div>
      {(credit || photos.length > 1) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 bg-photo-scrim px-4 pb-8 pt-2 text-xs text-on-photo">
          <span className="truncate" data-testid="hero-credit">{credit}</span>
          {photos.length > 1 && (
            <span className="flex shrink-0 items-center gap-1">
              <span aria-hidden="true" className="material-symbols-outlined text-[16px]">photo_library</span>
              <span className="num">{photos.length}</span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** Accessible photo lightbox: arrows (buttons and keys), Escape, focus trap, focus back to the opener, credits shown. */
export function PhotoLightbox({ photos, urlOf, hotelName, index, onIndex, onClose }: {
  photos: HotelPhoto[]; urlOf: (p: HotelPhoto) => string; hotelName: string; index: number; onIndex: (i: number) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const { t } = useT();
  const closeBtn = useRef<HTMLButtonElement>(null);
  const n = photos.length;
  const go = useCallback((d: number) => onIndex((index + d + n) % n), [index, n, onIndex]);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeBtn.current?.focus();
    return () => { document.body.style.overflow = overflow; opener?.focus?.(); };
  }, []);

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
    if (e.key === 'ArrowRight' && n > 1) { e.preventDefault(); go(1); return; }
    if (e.key === 'ArrowLeft' && n > 1) { e.preventDefault(); go(-1); return; }
    if (e.key !== 'Tab' || !dialog.current) return;
    const items = Array.from(dialog.current.querySelectorAll<HTMLElement>('button:not([disabled])'));
    if (items.length === 0) return;
    const firstEl = items[0];
    const lastEl = items[items.length - 1];
    if (e.shiftKey && document.activeElement === firstEl) { e.preventDefault(); lastEl.focus(); }
    else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); firstEl.focus(); }
  }

  const p = photos[index];
  if (!p) return null;
  const credit = creditText(p.credit, t);
  const navBtn = `flex h-12 w-12 items-center justify-center rounded-full bg-surface-container-lowest text-on-surface shadow-card transition hover:bg-surface-container-high active:scale-95 ${RING}`;
  return (
    <div ref={dialog} role="dialog" aria-modal="true" aria-label={t('{name} fotoğrafları', { name: hotelName })} onKeyDown={onKeyDown}
      className="fixed inset-0 z-[100] flex flex-col bg-black/90 text-on-photo" data-testid="photo-lightbox">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <p className="num text-sm" aria-live="polite">{`${index + 1} / ${n}`}</p>
        <button ref={closeBtn} type="button" aria-label={t('Kapat')} onClick={onClose} className={navBtn}>
          <span aria-hidden="true" className="material-symbols-outlined text-[24px]">close</span>
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 sm:px-20" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
        <Img src={urlOf(p)} alt={p.caption ?? hotelName} eager className="max-h-full max-w-full rounded-lg object-contain" />
        {n > 1 && (
          <>
            <button type="button" aria-label={t('Önceki fotoğraf')} onClick={() => go(-1)} className={`absolute left-3 top-1/2 -translate-y-1/2 ${navBtn}`}>
              <span aria-hidden="true" className="material-symbols-outlined text-[26px]">chevron_left</span>
            </button>
            <button type="button" aria-label={t('Sonraki fotoğraf')} onClick={() => go(1)} className={`absolute right-3 top-1/2 -translate-y-1/2 ${navBtn}`}>
              <span aria-hidden="true" className="material-symbols-outlined text-[26px]">chevron_right</span>
            </button>
          </>
        )}
      </div>
      <div className="space-y-0.5 px-4 pb-5 pt-3 text-center text-sm">
        {p.caption && <p>{p.caption}</p>}
        {credit && <p className="text-xs" data-testid="lightbox-credit">{credit}</p>}
      </div>
    </div>
  );
}

/** Up to three fact tiles (PHOTO-LED-DESIGN-CONTRACT 5.2); renders nothing without facts. */
export function FactTiles({ tiles }: { tiles: FactTile[] }) {
  if (tiles.length === 0) return null;
  return (
    <ul className="grid grid-cols-3 gap-3" data-testid="fact-tiles">
      {tiles.map(t => (
        <li key={t.key} className="flex min-h-24 flex-col items-center justify-center gap-1 rounded-photo bg-surface-container-lowest p-3 text-center shadow-card">
          <span aria-hidden="true" className="material-symbols-outlined text-[26px] text-primary">{FACT_ICON[t.key]}</span>
          <span className="text-sm font-semibold text-on-surface">{t.title}</span>
          {t.detail && <span className="text-xs text-on-surface-variant">{t.detail}</span>}
        </li>
      ))}
    </ul>
  );
}

/** "Gecelik ₺X'den" block of the booking card and the phone bar; nothing without a real price. */
export function NightlyPrice({ nightly, size = 'lg', rooms = 1 }: { nightly: { amount: number; currency: string } | null; size?: 'lg' | 'md'; rooms?: number }) {
  const { t, locale } = useT();
  if (!nightly) return null;
  return (
    <p className="min-w-0" data-testid="hotel-nightly">
      <span className="block text-sm text-on-surface-variant">{rooms >= 2 ? nightlyForText(rooms, t) : t('Gecelik')}</span>
      <span className={`num block truncate font-bold text-on-surface ${size === 'lg' ? 'text-2xl' : 'text-xl'}`}>{nightlyText(nightly, false, locale, t)}</span>
      {nightly.currency === 'TRY' && <ApproxForeign amount={nightly.amount} className="block" />}
    </p>
  );
}

/** Lightbox state helper: open at an index, close. */
export function useLightbox() {
  const [index, setIndex] = useState<number | null>(null);
  return { index, open: setIndex, close: () => setIndex(null), setIndex };
}
