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
import { canViewFinance, FINANCE_FORBIDDEN_TEXT } from '@/lib/partner-permissions';
import { hotelEarningsLines, hotelEarningsNote, type HotelEarnings } from '@/lib/hotel-earnings';
import { formatMoney } from '@/lib/partner-car';
import { toAmount } from '@/lib/partner';

const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const CHAIN = '';

/** s6: a receptionist (HOTEL_STAFF) got an empty shell and a 403 here; like Kazançlar he now sees "Erişim yok". */
export default function ReportsGate() {
  const { membership, loading } = usePartner();
  if (loading) return <LoadingRows />;
  if (!canViewFinance(membership)) {
    return <div className="space-y-space-md"><PageHeader title="Raporlar" />
      <EmptyState icon="lock" title="Erişim yok" description={FINANCE_FORBIDDEN_TEXT} /></div>;
  }
  return <ReportsPage />;
}

function ReportsPage() {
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

      <HotelByHotel organizationId={organizationId} month={month} roles={membership?.roles} />
    </div>
  );
}

const money = (v: number | string, currency: string) => formatMoney(toAmount(v), currency);

/** D150 "Otel otel": the money of the chosen month per hotel, the total equals Kazançlar for the same month. */
function HotelByHotel({ organizationId, month, roles }: { organizationId: string; month: string; roles: Parameters<typeof sectionErrorMessage>[1] }) {
  const toast = useToast();
  const key = `${organizationId}|${month}`;
  const [state, setState] = useState<{ key: string; data: HotelEarnings | null; error: unknown } | null>(null);

  useEffect(() => {
    let alive = true;
    hotelReportsApi.byHotel(organizationId, month)
      .then(res => { if (alive) setState({ key, data: res.data ?? null, error: null }); })
      .catch(e => { if (alive) setState({ key, data: null, error: e }); });
    return () => { alive = false; };
  }, [organizationId, month, key]);

  async function downloadCsv() {
    try {
      const blob = await hotelReportsApi.byHotelCsv(organizationId, month);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `waylo-otel-otel-${month}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(partnerErrorMessage(e, 'CSV indirilemedi'));
    }
  }

  const current = state?.key === key ? state : null;
  const data = current?.data ?? null;
  const lines = data ? hotelEarningsLines(data) : [];
  return (
    <section className="space-y-2" aria-labelledby="otel-otel-title" data-testid="otel-otel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="otel-otel-title" className="text-base font-semibold text-on-surface">Otel otel</h2>
        <Button variant="secondary" icon="download" className="min-h-11" disabled={!data || lines.length === 0} onClick={() => void downloadCsv()}>CSV indir</Button>
      </div>
      <p className="text-xs text-on-surface-variant">Seçtiğiniz ayda ödemesi alınan satışlar, otel otel. Net, komisyon ve stopaj düşüldükten sonra işletmenize kalan tutardır.</p>
      {!current ? <LoadingRows />
        : current.error ? <EmptyState icon="error" title="Otel otel tablo yüklenemedi" description={sectionErrorMessage(current.error, roles, 'Otel otel tablo yüklenemedi')} />
        : lines.length === 0 ? <EmptyState icon="payments" title="Bu ayda satış yok" description="Seçtiğiniz ayda ödemesi alınan bir satış bulunmuyor." />
        : (
          <Card>
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-labelledby="otel-otel-title">

            <table className="w-full text-sm">
              <caption className="sr-only">Otel otel ay sonu</caption>
              <thead>
                <tr className="text-left text-xs text-on-surface-variant">
                  <th scope="col" className="p-2">Otel</th>
                  <th scope="col" className="p-2 text-right">Satılan gece</th>
                  <th scope="col" className="p-2 text-right">Konukların ödediği (brüt)</th>
                  <th scope="col" className="p-2 text-right">Komisyon</th>
                  <th scope="col" className="p-2 text-right">Stopaj</th>
                  <th scope="col" className="p-2 text-right">Net (işletmenize)</th>
                  <th scope="col" className="p-2 text-right">İade edilen</th>
                </tr>
              </thead>
              <tbody>
                {lines.map(l => (
                  <tr key={l.key} className={cn('border-t border-outline-variant/50', l.total && 'font-semibold')}>
                    <th scope="row" className="p-2 text-left font-medium">{l.hotel}</th>
                    <td className="p-2 text-right tabular-nums">{l.row.nights}</td>
                    <td className="p-2 text-right tabular-nums">{money(l.row.gross, l.row.currency)}</td>
                    <td className="p-2 text-right tabular-nums">{money(l.row.commission, l.row.currency)}</td>
                    <td className="p-2 text-right tabular-nums">{money(l.row.withholding, l.row.currency)}</td>
                    <td className="p-2 text-right tabular-nums">{money(l.row.net, l.row.currency)}</td>
                    <td className="p-2 text-right tabular-nums">{money(l.row.refunded, l.row.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </Card>
        )}
      {data && lines.length > 0 && <p className="text-xs text-on-surface-variant" data-testid="otel-otel-note">{hotelEarningsNote(data)}</p>}
    </section>
  );
}
