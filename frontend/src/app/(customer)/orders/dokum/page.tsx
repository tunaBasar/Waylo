'use client';

import { useT } from '@/lib/i18n-context';
import { useState } from 'react';
import Link from 'next/link';
import { api, ApiError } from '@/lib/api';
import { DateField } from '@/components/calendar/DateField';
import { Field, inputClass } from '@/components/partner/ui';
import { formatDay, formatTry, istanbulToday } from '@/lib/group-request';
import {
  STATEMENT_BY_LABEL, STATEMENT_INTRO, STATEMENT_TITLE, monthRange, statementKinds, statementPaths, statementRangeError,
  type Statement, type StatementBy,
} from '@/lib/statement';

const PRINT_CSS = `@page{size:A4 landscape;margin:12mm}
@media print{body *{visibility:hidden}#statement,#statement *{visibility:visible}#statement{position:absolute;left:0;top:0;width:100%}
#statement table{font-size:9pt}#statement tr{break-inside:avoid}#statement .overflow-x-auto{overflow:visible}}`;

/** COMPANY-CUSTOMERS-CONTRACT 2 "Döküm al": date range, purchase or travel date, the table with totals, print and CSV. */
export default function StatementPage() {
  const { t, lang } = useT();
  const first = monthRange(istanbulToday());
  const [from, setFrom] = useState(first.from);
  const [to, setTo] = useState(first.to);
  const [by, setBy] = useState<StatementBy>('PURCHASE');
  const [data, setData] = useState<Statement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const wrong = statementRangeError(from, to);
    if (wrong) { setError(t(wrong)); return; }
    setBusy(true); setError(null);
    try {
      setData((await api.get<Statement>(statementPaths.json(from, to, by))).data);
    } catch (e) {
      setError(e instanceof ApiError ? t(e.message) : t('Döküm yüklenemedi. Bağlantınızı kontrol edip tekrar deneyin.'));
    } finally { setBusy(false); }
  };

  const csv = async () => {
    const wrong = statementRangeError(from, to);
    if (wrong) { setError(t(wrong)); return; }
    try {
      const blob = await api.getBlob(statementPaths.csv(from, to, by));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `waylo-dokum-${from}-${to}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e instanceof ApiError ? t(e.message) : t('Dosya indirilemedi. Tekrar deneyin.'));
    }
  };

  const m = (v: number) => formatTry(v, lang);
  return (
    <div className="space-y-space-md">
      <style>{PRINT_CSS}</style>
      <Link href="/orders" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline">{t('Seyahatlerime dön')}</Link>
      <header className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight text-on-surface">{t(STATEMENT_TITLE)}</h1>
        <p className="max-w-[65ch] text-sm text-on-surface-variant">{t(STATEMENT_INTRO)}</p>
      </header>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
        <Field label={t('Başlangıç')}><DateField kind="filter" value={from} onChange={setFrom} ariaLabel={t('Başlangıç')} /></Field>
        <Field label={t('Bitiş')}><DateField kind="filter" value={to} onChange={setTo} min={from} ariaLabel={t('Bitiş')} /></Field>
        <Field label={t('Tarih türü')}>
          <select value={by} onChange={e => setBy(e.target.value as StatementBy)} className={inputClass} data-testid="statement-by">
            {(Object.keys(STATEMENT_BY_LABEL) as StatementBy[]).map(k => <option key={k} value={k}>{t(STATEMENT_BY_LABEL[k])}</option>)}
          </select>
        </Field>
        <button type="button" onClick={() => void load()} disabled={busy} data-testid="statement-load"
          className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary active:opacity-90 disabled:opacity-50">
          {busy ? t('Yükleniyor...') : t('Dökümü göster')}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      {data && (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => window.print()} className="min-h-11 rounded-xl border border-outline px-4 text-sm font-semibold text-on-surface hover:bg-surface-container active:bg-surface-container-high">{t('Yazdır ya da PDF kaydet')}</button>
            <button type="button" onClick={() => void csv()} data-testid="statement-csv" className="min-h-11 rounded-xl border border-outline px-4 text-sm font-semibold text-on-surface hover:bg-surface-container active:bg-surface-container-high">{t('Excel için CSV indir')}</button>
          </div>
          <section id="statement" className="space-y-2 rounded-xl bg-white p-4 text-sm text-neutral-900 shadow-sm" data-testid="statement">
            <h2 className="text-base font-semibold">{t('Waylo sipariş dökümü, {from} - {to}', { from: formatDay(data.from, lang), to: formatDay(data.to, lang) })}</h2>
            <p className="text-neutral-600">{t(STATEMENT_BY_LABEL[data.by])}. {t('Belge fatura yerine geçmez.')}</p>
            {data.rows.length === 0 ? <p>{t('Bu aralıkta ödenmiş sipariş yok.')}</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[960px] border-collapse text-left text-xs">
                  <caption className="sr-only">{t('Sipariş dökümü')}</caption>
                  <thead>
                    <tr className="border-b border-neutral-300">
                      {['Sipariş no', 'Satın alma', 'Tür', 'Açıklama', 'Yolcular', 'Hizmet tarihleri', 'Brüt', 'KDV', 'Hizmet bedeli', 'İade', 'Kalan', 'Fatura unvanı', 'Masraf ya da proje kodu']
                        .map(h => <th key={h} scope="col" className="py-1 pr-2 font-semibold">{t(h)}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map(r => (
                      <tr key={`${r.orderId}-${r.share}`} className="border-b border-neutral-200 align-top">
                        <td className="py-1 pr-2 num">{r.orderCode}{r.share ? <span className="block text-neutral-600">{t('sizin payınız')}</span> : null}</td>
                        <td className="py-1 pr-2 num">{formatDay(r.purchaseDate, lang)}</td>
                        <td className="py-1 pr-2">{statementKinds(r, t)}</td>
                        <td className="py-1 pr-2">{r.description}</td>
                        <td className="py-1 pr-2">{r.travellers}</td>
                        <td className="py-1 pr-2 num">{formatDay(r.serviceStart, lang)}{r.serviceEnd && r.serviceEnd !== r.serviceStart ? ` - ${formatDay(r.serviceEnd, lang)}` : ''}</td>
                        <td className="py-1 pr-2 num text-right">{m(r.gross)}</td>
                        <td className="py-1 pr-2 num text-right">{m(r.vat)}</td>
                        <td className="py-1 pr-2 num text-right">{m(r.serviceFee)}</td>
                        <td className="py-1 pr-2 num text-right">{m(r.refunded)}</td>
                        <td className="py-1 pr-2 num text-right">{m(r.remaining)}</td>
                        <td className="py-1 pr-2">{r.invoiceTitle ?? ''}</td>
                        <td className="py-1 pr-2">{r.costCode ?? ''}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="font-semibold" data-testid="statement-totals">
                      <th scope="row" colSpan={6} className="py-2 pr-2 text-right">{t('Toplam ({count} satır)', { count: data.totals.count })}</th>
                      <td className="py-2 pr-2 num text-right">{m(data.totals.gross)}</td>
                      <td className="py-2 pr-2 num text-right">{m(data.totals.vat)}</td>
                      <td className="py-2 pr-2 num text-right">{m(data.totals.serviceFee)}</td>
                      <td className="py-2 pr-2 num text-right">{m(data.totals.refunded)}</td>
                      <td className="py-2 pr-2 num text-right">{m(data.totals.remaining)}</td>
                      <td colSpan={2} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
