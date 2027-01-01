'use client';

import { useCallback, useEffect, useState } from 'react';
import { ReturnRecordView } from '@/components/car/ReturnRecordView';
import { PhotoGrid } from '@/components/car/HandoverPhotos';
import { Button, Card, inputClass } from '@/components/partner/ui';
import { DEPOSIT_NOTICE, type CarMoney, type ReturnDetail } from '@/lib/car-return';
import { type SupportCase } from '@/lib/support';
import {
  OUTCOME_NOTICE, OUTCOME_ORDER, disputeApi, disputedCar, outcomeBody, outcomeErrors, outcomeLabel, type OutcomeForm,
} from '@/lib/support-dispute';
import { errorText } from '@/lib/error-text';

const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' }) : 'Girilmemiş';
const money = (n: number, currency: string) =>
  new Intl.NumberFormat('tr-TR', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(n);

/**
 * D134: the return record of the disputed car, the same for Waylo and the company (partner screens stay Turkish).
 * Pickup and return photos, km, fuel, times, amounts by kind, the company's note, every version and the deposit rule.
 */
export function DisputeReturnRecord({ orderItemId, loadCars, loadDetail, loadPhoto }: {
  orderItemId: string | null;
  loadCars: () => Promise<CarMoney[]>;
  loadDetail: (rentalId: string) => Promise<ReturnDetail>;
  loadPhoto: (rentalId: string, photoId: string) => Promise<Blob>;
}) {
  const [state, setState] = useState<{ rentalId: string; detail: ReturnDetail } | 'none' | 'error' | null>(null);
  useEffect(() => {
    let alive = true;
    loadCars().then(async cars => {
      const car = disputedCar(cars, orderItemId);
      if (!car) { if (alive) setState('none'); return; }
      const detail = await loadDetail(car.rentalId);
      if (alive) setState({ rentalId: car.rentalId, detail });
    }).catch(() => { if (alive) setState('error'); });
    return () => { alive = false; };
  }, [orderItemId, loadCars, loadDetail]);

  const photo = useCallback((id: string) => (typeof state === 'object' && state ? loadPhoto(state.rentalId, id) : Promise.reject(new Error('no rental'))),
    [state, loadPhoto]);

  if (state === null) return <p className="text-sm text-on-surface-variant">İade kaydı yükleniyor…</p>;
  if (state === 'error') return <p role="alert" className="text-sm text-error">İade kaydı yüklenemedi.</p>;
  if (state === 'none') return <p className="text-sm text-on-surface-variant" data-testid="dispute-no-rental">Bu siparişte teslim alınmış bir araç bulunamadı.</p>;
  const { detail } = state;
  const f = detail.facts;
  const older = detail.versions.filter(v => !detail.current || v.version !== detail.current.version);
  return (
    <div className="space-y-3" data-testid="dispute-return-record">
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
        <dt className="text-on-surface-variant">Planlanan alış</dt><dd className="num">{when(f.pickupAt)}</dd>
        <dt className="text-on-surface-variant">Teslim alındı</dt><dd className="num">{when(f.pickedUpAt)}</dd>
        <dt className="text-on-surface-variant">Planlanan dönüş</dt><dd className="num">{when(f.returnAt)}</dd>
        {f.allowedKm != null && <><dt className="text-on-surface-variant">Km hakkı</dt><dd className="num">{f.allowedKm}</dd></>}
        {f.extraKmFee != null && <><dt className="text-on-surface-variant">Fazla km ücreti</dt><dd className="num">{money(f.extraKmFee, f.currency)} / km</dd></>}
        {f.depositAmount != null && <><dt className="text-on-surface-variant">Depozito</dt><dd className="num">{money(f.depositAmount, f.currency)}</dd></>}
      </dl>
      <p className="text-xs text-on-surface-variant" data-testid="dispute-deposit">{f.depositNotice || DEPOSIT_NOTICE}</p>
      <PhotoGrid title="Teslimde" ids={f.pickupPhotoIds ?? []} loadPhoto={photo} />
      {detail.current ? (
        <div className="space-y-1">
          <p className="text-sm font-semibold">
            Dönüş kaydı, sürüm {detail.current.version} · {when(detail.current.recordedAt)}
          </p>
          <ReturnRecordView record={detail.current} loadPhoto={photo} />
        </div>
      ) : <p className="text-sm text-on-surface-variant">Dönüş kaydı henüz girilmedi.</p>}
      {older.length > 0 && (
        <details className="rounded-xl bg-surface-container-low p-3 text-sm" data-testid="dispute-versions">
          <summary className="min-h-11 cursor-pointer font-semibold">Önceki sürümler ({older.length})</summary>
          <ul className="mt-2 space-y-3">
            {older.map(v => (
              <li key={v.version} className="space-y-1">
                <p className="font-semibold">Sürüm {v.version} · {when(v.recordedAt)} · toplam {money(v.chargesTotal, v.currency)}</p>
                <ReturnRecordView record={v} loadPhoto={photo} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/**
 * "Firmaya sor" for every support case that belongs to one company (hotel, bus, car or tour order; the case carries
 * the company as supplierOrganizationId). The company gets a mail, answers in the case with text and photos, the
 * customer sees the question and the answer. Cases without a company (Waylo's own, multi-company orders) show nothing.
 */
export function AskCompany({ detail, onChange, placeholder = 'Örnek: Müşterinin rezervasyonu sizde görünüyor mu, giriş saati nedir?' }: {
  detail: SupportCase; onChange: (c: SupportCase) => void; placeholder?: string;
}) {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (detail.status === 'CLOSED' || !detail.supplierOrganizationId) return null;
  const ask = async () => {
    if (!question.trim()) { setError('Firmaya sorunuzu yazın.'); return; }
    setBusy(true);
    setError(null);
    try { onChange((await disputeApi.askCompany(detail.id, question.trim())).data); setQuestion(''); }
    catch (e) { setError(errorText(e, (s: string) => s, 'tr', 'İşlem başarısız')); }
    finally { setBusy(false); }
  };
  return (
    <section className="space-y-2" aria-labelledby={`ask-company-${detail.id}`} data-testid="ask-company">
      <h4 id={`ask-company-${detail.id}`} className="text-sm font-semibold">Firmaya sor</h4>
      <p className="text-xs text-on-surface-variant">Firma e-posta alır ve yanıtını, varsa fotoğraflarla, bu talebe yazar. Müşteri soruyu ve yanıtı görür.</p>
      <textarea className={inputClass} rows={2} maxLength={4000} value={question} onChange={e => setQuestion(e.target.value)}
        placeholder={placeholder} aria-label="Firmaya sorunuz" data-testid="dispute-question" />
      <Button disabled={busy} onClick={() => { void ask(); }} data-testid="dispute-ask">Firmaya sor</Button>
      {detail.companyAskedAt && <p className="text-xs text-on-surface-variant">Son soru {when(detail.companyAskedAt)}, yanıt bekleniyor.</p>}
      {error && <p role="alert" className="text-xs text-error">{error}</p>}
    </section>
  );
}

/** D134 operations: the case file of a car return dispute, above the thread on the admin support page. */
export function DisputeCaseFile({ detail, onChange }: { detail: SupportCase; onChange: (c: SupportCase) => void }) {
  const [form, setForm] = useState<OutcomeForm>({ outcome: '', amount: '', reason: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const orderId = detail.orderId ?? '';
  const loadCars = useCallback(async () => (await disputeApi.adminOrderCars(orderId)).data ?? [], [orderId]);
  const loadDetail = useCallback(async (rentalId: string) => (await disputeApi.adminReturn(rentalId)).data, []);
  const closed = detail.status === 'CLOSED';

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { setError(errorText(e, (s: string) => s, 'tr', 'İşlem başarısız')); } finally { setBusy(false); }
  };

  const decide = () => {
    const e = outcomeErrors(form);
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    void run(async () => { onChange((await disputeApi.decide(detail.id, outcomeBody(form))).data); setForm({ outcome: '', amount: '', reason: '' }); });
  };

  return (
    <div data-testid="dispute-case-file"><Card className="space-y-4 p-4">
      <h3 className="text-base font-semibold">Araç iadesi itirazı: dosya</h3>
      <DisputeReturnRecord orderItemId={detail.orderItemId} loadCars={loadCars} loadDetail={loadDetail} loadPhoto={disputeApi.adminReturnPhoto} />

      <AskCompany detail={detail} onChange={onChange} placeholder="Örnek: Hasarın teslimdeki ve dönüşteki fotoğraflarını gönderir misiniz?" />

      {!closed && (
        <section className="space-y-2" aria-labelledby="outcome-title">
          <h4 id="outcome-title" className="text-sm font-semibold">{detail.outcome ? 'Sonucu değiştir' : 'Sonucu yaz'}</h4>
          <p className="text-xs text-on-surface-variant">{OUTCOME_NOTICE}</p>
          <fieldset className="flex flex-wrap gap-3">
            <legend className="sr-only">Sonuç</legend>
            {OUTCOME_ORDER.map(o => (
              <label key={o} className="flex min-h-11 items-center gap-2 text-sm">
                <input type="radio" name="dispute-outcome" value={o} checked={form.outcome === o} data-testid={`dispute-outcome-${o}`}
                  onChange={() => setForm(f => ({ ...f, outcome: o }))} />
                {outcomeLabel(o)}
              </label>
            ))}
          </fieldset>
          {errors.outcome && <p className="text-xs text-error">{errors.outcome}</p>}
          <label className="block text-sm">
            Uzlaşılan tutar (TL){form.outcome === 'SETTLED' ? '' : ', isteğe bağlı'}
            <input className={inputClass} inputMode="decimal" value={form.amount} data-testid="dispute-amount"
              onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} />
          </label>
          {errors.amount && <p className="text-xs text-error">{errors.amount}</p>}
          <label className="block text-sm">
            Gerekçe (müşteri ve firma görür)
            <textarea className={inputClass} rows={2} maxLength={1000} value={form.reason} data-testid="dispute-reason"
              onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} />
          </label>
          {errors.reason && <p className="text-xs text-error">{errors.reason}</p>}
          <Button disabled={busy} onClick={decide} data-testid="dispute-decide">Sonucu kaydet</Button>
        </section>
      )}
      {error && <p role="alert" className="text-xs text-error">{error}</p>}
    </Card></div>
  );
}
