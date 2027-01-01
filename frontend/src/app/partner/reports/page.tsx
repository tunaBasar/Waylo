'use client';

/**
 * "Raporlar" (D123 4.3): one month of one hotel or of the whole chain, from stored rows only, a formula next to
 * every number, CSV for Excel.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { usePartner } from '@/lib/partner-context';
import { partnerErrorMessage, sectionErrorMessage } from '@/lib/partner';
import { Button, Card, EmptyState, LoadingRows, PageHeader, inputClass } from '@/components/partner/ui';
import { cn } from '@/lib/utils';
import { leadTimeLabel, monthOptions, reportLines, type MonthReport } from '@/lib/hotel-reports';
import { hotelReportsApi } from '@/lib/hotel-reports-api';

const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const CHAIN = '';

export default function ReportsPage() {
  const toast = useToast();
  const { organizationId, hotels, hotelId: currentHotel, membership, loading } = usePartner();
  const today = useMemo(() => toIso(new Date()), []);
  const months = useMemo(() => monthOptions(today), [today]);
  const [month, setMonth] = useState(today.slice(0, 7));
  // the chain report checks every hotel of the organisation: only the organisation owner may open it (s6, manager 403)
  const chainAllowed = membership?.roles.some(r => r.role === 'ORGANIZATION_OWNER' && r.scopeType === 'ORGANIZATION') ?? false;
  const [scope, setScope] = useState<string>(currentHotel ?? CHAIN);
  const [report, setReport] = useState<MonthReport | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const request = useRef(0);

  const load = useCallback(async (orgId: string, m: string, hotelId: string) => {
    const mine = ++request.current;
    setBusy(true);
    try {
      const r = (await hotelReportsApi.month(orgId, m, hotelId || undefined)).data ?? null;
      if (mine === request.current) { setReport(r); setError(null); }
    } catch (e) {
      if (mine === request.current) { setReport(null); setError(e); }
    } finally {
      if (mine === request.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!organizationId) return;
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return load(organizationId, month, scope); });
    return () => { cancelled = true; };
  }, [organizationId, month, scope, load]);

  async function downloadCsv() {
    if (!organizationId) return;
    try {
      const blob = await hotelReportsApi.csv(organizationId, month, scope || undefined);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `waylo-rapor-${month}${scope ? '' : '-zincir'}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(partnerErrorMessage(e, 'CSV indirilemedi'));
    }
  }

  if (loading) return <LoadingRows />;
  if (!organizationId || hotels.length === 0) {
    return <div className="space-y-space-md"><PageHeader title="Raporlar" />
      <EmptyState icon="domain" title="Otel yok" description="Rapor için önce bir otel ekleyin." /></div>;
  }

  return (
    <div className="space-y-space-md">
      <PageHeader title="Raporlar"
        subtitle="Aylık doluluk ve gelir. Tutarlar konuğun Waylo'da ödediği tutardır (komisyon düşülmeden). Size ödenecek tutarı Kazançlar sayfasında görürsünüz."
        actions={<Button variant="secondary" icon="download" className="min-h-11" disabled={!report || busy} onClick={() => void downloadCsv()}>CSV indir</Button>} />

      <Card className="p-3 flex flex-wrap items-end gap-3">
        <label className="space-y-1 min-w-[180px]">
          <span className="text-[11px] font-medium text-on-surface-variant">Ay</span>
          <select className={cn(inputClass, 'min-h-11')} value={month} onChange={e => setMonth(e.target.value)}>
            {months.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </label>
        <label className="space-y-1 min-w-[200px]">
          <span className="text-[11px] font-medium text-on-surface-variant">Kapsam</span>
          <select className={cn(inputClass, 'min-h-11')} value={scope} onChange={e => setScope(e.target.value)}>
            {hotels.length > 1 && chainAllowed && <option value={CHAIN}>Tüm otelleriniz (zincir)</option>}
            {hotels.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </label>
      </Card>

      {busy && !report ? <LoadingRows />
        : error ? <EmptyState icon="error" title="Rapor yüklenemedi" description={sectionErrorMessage(error, membership?.roles, 'Rapor yüklenemedi')} />
        : report && (
          <>
            <Card className={cn('divide-y divide-outline-variant/50', busy && 'opacity-60')}>
              {reportLines(report).map(l => (
                <div key={l.key} className="p-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <div className="flex-1 min-w-[200px] text-sm font-medium text-on-surface">{l.label}</div>
                  <div className="text-base font-semibold text-on-surface tabular-nums">{l.value}</div>
                  <div className="w-full text-xs text-on-surface-variant">Formül: {l.formula}</div>
                </div>
              ))}
            </Card>
            <Card className="p-3 space-y-2">
              <h2 className="font-medium text-on-surface">Konuklar ne kadar önceden rezervasyon yapıyor</h2>
              <p className="text-xs text-on-surface-variant">Formül: onaylı Waylo rezervasyonlarında onay tarihi ile giriş tarihi arasındaki gün. Bu ay girişli rezervasyonlar.</p>
              <ul className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {report.leadTime.map(b => (
                  <li key={b.key} className="rounded-lg border border-outline-variant p-2">
                    <div className="text-xs text-on-surface-variant">{leadTimeLabel(b)}</div>
                    <div className="text-base font-semibold tabular-nums">{b.bookings}</div>
                  </li>
                ))}
              </ul>
            </Card>
          </>
        )}
    </div>
  );
}
