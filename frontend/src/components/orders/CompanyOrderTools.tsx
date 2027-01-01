'use client';

import { useT } from '@/lib/i18n-context';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api, ApiError } from '@/lib/api';
import { COST_CODE_HINT, COST_CODE_LABEL, STATEMENT_TITLE, normalizeCostCode, statementPaths } from '@/lib/statement';
import { companyProfilePaths, repeatFlightSearch, repeatHotel, type RepeatItem } from '@/lib/company-profile';

/** COMPANY-CUSTOMERS-CONTRACT 2 and 3.4: the company links on "Seyahatlerim". */
export function OrdersCompanyLinks() {
  const { t } = useT();
  const cls = 'inline-flex min-h-11 items-center gap-1 rounded-xl border border-outline-variant px-3 text-sm font-semibold text-on-surface hover:bg-surface-container active:bg-surface-container-high';
  return (
    <div className="flex flex-wrap gap-2" data-testid="orders-company-links">
      <Link href="/orders/dokum" className={cls} data-testid="statement-link">
        <span className="material-symbols-outlined text-base" aria-hidden="true">table_view</span>{t(STATEMENT_TITLE)}
      </Link>
      <Link href="/profile/sirket" className={cls} data-testid="company-profile-link">
        <span className="material-symbols-outlined text-base" aria-hidden="true">domain</span>{t('Şirket bilgilerim')}
      </Link>
    </div>
  );
}

/** COMPANY-CUSTOMERS-CONTRACT 3.4 and y1: "Muhasebeye gönder" (stored address only) and "Bu yolculuğu tekrar al". */
export function PaidOrderActions({ orderId, owner, items }: { orderId: string; owner: boolean; items: (RepeatItem & { hotelId?: string | null; adults?: number | null })[] }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const hotel = repeatHotel(items);
  const sending = useRef(false);
  // y1: the flight search of the same route and party, else the same hotel for the same party (dates chosen anew)
  const repeat = repeatFlightSearch(items) ?? (hotel ? `/hotels/${encodeURIComponent(hotel.hotelId)}?adults=${hotel.adults}` : null);
  const send = async () => {
    if (busy || sending.current) return; // y1: one send per tap, a quick second tap must not send (and count) again
    sending.current = true;
    setBusy(true); setMsg(null); setOk(false);
    try {
      const r = (await api.post<{ sentTo: string; sentToday: number; limit: number }>(companyProfilePaths.sendToAccounting(orderId), {})).data;
      setOk(true);
      setMsg(t('Belge {to} adresine gönderildi. Bugün {count}/{limit}.', { to: r.sentTo, count: r.sentToday, limit: r.limit }));
    } catch (e) {
      setMsg(e instanceof ApiError ? t(e.message) : t('Gönderilemedi. Tekrar deneyin.'));
    } finally { setBusy(false); sending.current = false; }
  };
  const cls = 'inline-flex min-h-11 items-center rounded-xl border border-outline-variant px-3 text-sm font-semibold text-on-surface hover:bg-surface-container active:bg-surface-container-high disabled:opacity-50';
  return (
    <div className="mt-2 space-y-1">
      <div className="flex flex-wrap gap-2">
        {owner && <button type="button" onClick={() => void send()} disabled={busy} className={cls} data-testid="send-to-accounting">{t('Muhasebeye gönder')}</button>}
        {repeat && <Link href={repeat} className={cls} data-testid="repeat-trip">{t('Bu yolculuğu tekrar al')}</Link>}
      </div>
      {msg && <p role={ok ? 'status' : 'alert'} className={`text-xs ${ok ? 'text-on-surface-variant' : 'text-error'}`}>{msg}{!ok && <> <Link href="/profile/sirket" className="font-semibold text-primary underline">{t('Şirket bilgilerim')}</Link></>}</p>}
    </div>
  );
}

/** COMPANY-CUSTOMERS-CONTRACT 2.2: the optional cost code of an own order, before and after paying. */
export function CostCodeField({ orderId, owner }: { orderId: string; owner: boolean }) {
  const { t } = useT();
  const [code, setCode] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!owner) return;
    let alive = true;
    api.get<{ costCode: string | null }>(statementPaths.costCode(orderId))
      .then(r => { if (alive) { setCode(r.data?.costCode ?? null); setLoaded(true); } })
      .catch(() => { /* the field stays hidden */ });
    return () => { alive = false; };
  }, [orderId, owner]);

  if (!owner || !loaded) return null;
  const save = async () => {
    const { value, error: wrong } = normalizeCostCode(draft);
    if (wrong) { setError(t(wrong)); return; }
    setBusy(true); setError(null);
    try {
      setCode((await api.put<{ costCode: string | null }>(statementPaths.costCode(orderId), { costCode: value })).data?.costCode ?? null);
      setEditing(false);
    } catch (e) {
      setError(e instanceof ApiError ? t(e.message) : t('Kaydedilemedi. Tekrar deneyin.'));
    } finally { setBusy(false); }
  };

  if (!editing) {
    return (
      <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-on-surface-variant" data-testid="cost-code">
        <span>{t(COST_CODE_LABEL)}: <span className="font-medium text-on-surface">{code ?? t('yok')}</span></span>
        <button type="button" onClick={() => { setDraft(code ?? ''); setEditing(true); }}
          className="min-h-11 rounded-lg px-2 font-semibold text-primary hover:bg-surface-container active:bg-surface-container-high">
          {code ? t('Değiştir') : t('Ekle')}
        </button>
      </p>
    );
  }
  const id = `cost-code-${orderId}`;
  return (
    <div className="mt-2 space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-on-surface">{t(COST_CODE_LABEL)}</label>
      <div className="flex flex-wrap gap-2">
        <input id={id} value={draft} onChange={e => setDraft(e.target.value)} maxLength={40} data-testid="cost-code-input"
          aria-invalid={error ? true : undefined} aria-describedby={`${id}-hint`}
          className="min-h-11 flex-1 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm text-on-surface" />
        <button type="button" onClick={() => void save()} disabled={busy} data-testid="cost-code-save"
          className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary disabled:opacity-50">{t('Kaydet')}</button>
        <button type="button" onClick={() => setEditing(false)} className="min-h-11 rounded-lg px-3 text-sm font-semibold text-primary">{t('Vazgeç')}</button>
      </div>
      <p id={`${id}-hint`} className="text-xs text-on-surface-variant">{t(COST_CODE_HINT)}</p>
      {error && <p role="alert" className="text-xs text-error">{error}</p>}
    </div>
  );
}
