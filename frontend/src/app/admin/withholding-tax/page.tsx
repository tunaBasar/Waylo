'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  csvFileName, csvPath, defaultReportMonth, dueNote, EMPTY_MONTH_TEXT, formatTl, isValidMonth, reportPath,
} from '@/lib/withholding';
import type { WithholdingReport } from '@/lib/withholding';

export default function WithholdingTaxPage() {
  const { user } = useAuth();
  const [month, setMonth] = useState(() => defaultReportMonth());
  const [report, setReport] = useState<WithholdingReport | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (m: string) => {
    if (!isValidMonth(m)) return;
    setError('');
    try {
      setReport((await api.get<WithholdingReport>(reportPath(m))).data);
    } catch (cause) {
      setReport(null);
      setError(cause instanceof ApiError && cause.status === 403 ? 'Bu raporu görme yetkiniz yok.' : 'Stopaj raporu yüklenemedi.');
    }
  }, []);

  useEffect(() => {
    if (user?.role !== 'ADMIN') return;
    let alive = true;
    void Promise.resolve().then(() => { if (alive) return load(month); });
    return () => { alive = false; };
  }, [user, month, load]);

  async function download() {
    if (!isValidMonth(month)) return;
    setBusy(true);
    setError('');
    try {
      const blob = await api.getBlob(csvPath(month));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = csvFileName(month);
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError('CSV indirilemedi.');
    } finally {
      setBusy(false);
    }
  }

  if (user?.role !== 'ADMIN') {
    return <div className="py-12 text-center"><span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">lock</span><p className="text-sm text-on-surface-variant">Bu sayfa yalnızca yöneticiler içindir</p></div>;
  }

  return (
    <div className="space-y-space-md">
      <h2 className="text-xl font-semibold text-on-surface tracking-tight">Stopaj raporu</h2>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-medium text-on-surface-variant">
          Ay
          <input type="month" value={month} onChange={e => setMonth(e.target.value)}
            className="mt-1 block min-h-11 rounded-lg bg-surface-container px-3 py-2 text-sm text-on-surface" />
        </label>
        <button type="button" onClick={() => void download()} disabled={busy || !isValidMonth(month) || !report || report.rows.length === 0}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary disabled:opacity-60">
          <span aria-hidden="true" className="material-symbols-outlined text-base">download</span>
          {busy ? 'İndiriliyor...' : 'CSV indir'}
        </button>
      </div>
      {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}

      {report && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-surface-container-lowest p-4 shadow-sm">
              <p className="text-xs text-on-surface-variant">Toplam matrah</p>
              <p className="text-xl font-bold text-on-surface" data-testid="total-base">{formatTl(report.totalBase)}</p>
            </div>
            <div className="rounded-xl bg-surface-container-lowest p-4 shadow-sm">
              <p className="text-xs text-on-surface-variant">Toplam stopaj</p>
              <p className="text-xl font-bold text-on-surface" data-testid="total-withheld">{formatTl(report.totalWithheld)}</p>
            </div>
          </div>

          <div className="rounded-xl bg-surface-container-lowest p-4 shadow-sm">
            {report.rows.length === 0 ? <p className="text-sm text-on-surface-variant">{EMPTY_MONTH_TEXT}</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <caption className="sr-only">Stopaj raporu {report.month}</caption>
                  <thead>
                    <tr className="text-left text-on-surface-variant">
                      <th scope="col" className="py-1 pr-2">Unvan</th><th scope="col" className="pr-2">VKN/TCKN</th>
                      <th scope="col" className="pr-2 text-right">Kalem sayısı</th><th scope="col" className="pr-2 text-right">Matrah</th><th scope="col" className="text-right">Stopaj</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.map(r => (
                      <tr key={r.organizationId} className="border-t border-outline-variant">
                        <td className="py-2 pr-2">{r.legalTitle ?? '-'}</td>
                        <td className="pr-2 font-mono">{r.taxId ?? '-'}</td>
                        <td className="pr-2 text-right">{r.itemCount}</td>
                        <td className="pr-2 text-right">{formatTl(r.base)}</td>
                        <td className="text-right">{formatTl(r.withheld)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <p className="text-xs text-on-surface-variant">{dueNote(report.dueDate)}</p>
        </>
      )}
    </div>
  );
}
