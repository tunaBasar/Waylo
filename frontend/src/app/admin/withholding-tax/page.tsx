'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, DataTable, EmptyState, Field, PageHeader, StatCard, Toolbar, inputClass } from '@/components/panel';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  csvFileName, csvPath, currentReportMonth, defaultReportMonth, monthNote, EMPTY_MONTH_TEXT, formatTl, isValidMonth, reportPath,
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
      <PageHeader title="Stopaj raporu" />
      <Toolbar>
        <Field label="Ay">
          <input type="month" value={month} onChange={e => setMonth(e.target.value)} className={inputClass} />
        </Field>
        <Button type="button" variant="secondary" onClick={() => setMonth(currentReportMonth())}>Bu ay</Button>
        <Button type="button" icon="download" onClick={() => void download()} disabled={busy || !isValidMonth(month) || !report || report.rows.length === 0}>
          {busy ? 'İndiriliyor...' : 'CSV indir'}
        </Button>
      </Toolbar>
      {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}

      {report && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <StatCard label="Toplam matrah" value={<span data-testid="total-base">{formatTl(report.totalBase)}</span>} />
            <StatCard label="Toplam stopaj" value={<span data-testid="total-withheld">{formatTl(report.totalWithheld)}</span>} />
          </div>

          <DataTable
            caption={`Stopaj raporu ${report.month}`}
            rows={report.rows}
            rowKey={r => r.organizationId}
            empty={<EmptyState bare icon="receipt_long" title={EMPTY_MONTH_TEXT} />}
            columns={[
              { key: 'title', header: 'Unvan', primary: true, cell: r => r.legalTitle ?? '-' },
              { key: 'tax', header: 'VKN/TCKN', cell: r => <span className="num">{r.taxId ?? '-'}</span> },
              { key: 'count', header: 'Kalem sayısı', numeric: true, cell: r => r.itemCount },
              { key: 'base', header: 'Matrah', numeric: true, cell: r => formatTl(r.base) },
              { key: 'withheld', header: 'Stopaj', numeric: true, cell: r => formatTl(r.withheld) },
            ]}
          />
          <p className="text-xs text-on-surface-variant" data-testid="withholding-month-note">{monthNote(report.month, report.dueDate)}</p>
        </>
      )}
    </div>
  );
}
