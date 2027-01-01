'use client';

import { useT } from '@/lib/i18n-context';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { formatDay, requestCode, roomGroups, type PrintList } from '@/lib/group-request';

export const PRINT_PERSONAL_DATA_TEXT = 'Bu kâğıt kişisel veri içerir. İşiniz bitince saklamayın, güvenli biçimde imha edin.';

const PRINT_CSS = '@media print { body * { visibility: hidden; } [data-print-list], [data-print-list] * { visibility: visible; } '
  + '[data-print-list] { position: absolute; inset: 0; color: #000; background: #fff; } [data-print-hide] { display: none !important; } '
  + '[data-print-block] { break-inside: avoid; } }';

/**
 * D151 print page of a group list: full names and rooms, no identity number, no birth date, no price. The server logs
 * every open without names. kind ROOMS: one room per block; PASSENGERS: numbered list with the room.
 */
export function GroupPrintList({ path, kind }: { path: string; kind: 'ROOMS' | 'PASSENGERS' }) {
  const { t, lang } = useT();
  const [data, setData] = useState<PrintList | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api.get<PrintList>(path).then(r => { if (alive) setData(r.data); })
      .catch(e => { if (alive) setError(e instanceof ApiError ? t(e.message) : t('Liste yüklenemedi. Sayfayı yenileyin.')); });
    return () => { alive = false; };
  }, [path, t]);

  if (error) return <p role="alert" className="mx-auto max-w-3xl text-sm text-error">{error}</p>;
  if (!data) return <p role="status" className="mx-auto max-w-3xl text-sm text-on-surface-variant">{t('Yükleniyor...')}</p>;
  const { rooms, noRoom } = roomGroups(data.passengers);
  const name = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`;

  return (
    <div className="mx-auto max-w-3xl space-y-space-md text-on-surface" data-print-list>
      <style>{PRINT_CSS}</style>
      <header className="space-y-1">
        <h2 className="break-words text-2xl font-semibold">{kind === 'ROOMS' ? t('Oda listesi') : t('Yolcu listesi')}</h2>
        <p className="break-words text-sm">
          {data.organizationName}, {data.destination}, {formatDay(data.startDate, lang)} - {formatDay(data.endDate, lang)}, {requestCode(data.requestId)}
        </p>
        <p className="text-sm">{t('{count} kişi', { count: data.passengers.length })}{kind === 'ROOMS' && data.rooms != null ? `, ${t('teklifte {count} oda', { count: data.rooms })}` : ''}</p>
        <p className="text-sm font-semibold" data-testid="print-personal-data">{t(PRINT_PERSONAL_DATA_TEXT)}</p>
      </header>
      <button type="button" onClick={() => window.print()} data-print-hide
        className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary active:opacity-90">{t('Yazdır')}</button>
      {kind === 'ROOMS' ? (
        <div className="space-y-3">
          {rooms.map(g => (
            <section key={g.room} data-print-block className="rounded-lg border border-outline-variant p-3">
              <h3 className="font-semibold">{t('Oda {room}', { room: g.room })} ({t('{count} kişi', { count: g.people.length })})</h3>
              <ul className="list-disc pl-5">{g.people.map(p => <li key={p.position} className="break-words">{name(p)}</li>)}</ul>
            </section>
          ))}
          {noRoom.length > 0 && (
            <section data-print-block className="rounded-lg border border-outline-variant p-3">
              <h3 className="font-semibold">{t('Henüz odası olmayanlar ({count} kişi)', { count: noRoom.length })}</h3>
              <ul className="list-disc pl-5">{noRoom.map(p => <li key={p.position} className="break-words">{name(p)}</li>)}</ul>
            </section>
          )}
        </div>
      ) : (
        <ol className="list-decimal space-y-1 pl-8">
          {data.passengers.map(p => <li key={p.position} className="break-words">{name(p)}{p.room ? `, ${t('Oda {room}', { room: p.room })}` : ''}</li>)}
        </ol>
      )}
    </div>
  );
}
