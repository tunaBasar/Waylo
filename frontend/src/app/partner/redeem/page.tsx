'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ApiError } from '@/lib/api';
import { isRedeemCode, redeemCode } from '@/lib/voucher-redeem';
import { usePartner } from '@/lib/partner-context';
import { parseVoucherPayload, redeemErrorMessage } from '@/lib/voucher';
import { displayItemText } from '@/lib/order-text';
import { guestLine } from '@/lib/guest';
import { Button, Field, PageHeader, Section, inputClass } from '@/components/panel';
import { CAMERA_TEXT, cameraErrorText, frameSize, scanIntervalMs, scanMode } from '@/lib/qr-scan';
import { PickupValuesForm } from '@/components/partner/car/PickupValuesForm';
import { BusScanResult, type BusScan } from '@/components/partner/BusScanResult';
import { PickupPhotosCard } from '@/components/car/HandoverPhotos';
import { carReturnApi } from '@/lib/car-return-api';
import { firstProblem } from '@/lib/form-gate';

interface RedeemResult {
  voucherId: string;
  orderItemId: string;
  description: string;
  amountReleased: number | null;
  currency: string;
  redeemedAt: string;
  guestFirstName?: string | null;
  guestLastName?: string | null;
  adults?: number | null;
  childrenCount?: number | null;
  /** DECISIONS-3112 1.1: CAR pickup, the money opens with the return record. */
  notice?: string | null;
  /** CAR pickup: the rental, for the optional "Teslim bilgileri". */
  rentalId?: string | null;
  /** BUS-BOARDING-CONTRACT 2: the booking's passengers after a BUS scan. */
  bus?: BusScan | null;
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}

function createDetector(): BarcodeDetectorLike | null {
  const Ctor = (globalThis as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
  return Ctor ? new Ctor({ formats: ['qr_code'] }) : null;
}

function detectMode() {
  return scanMode(createDetector() !== null, !!navigator.mediaDevices?.getUserMedia);
}

/** jsQR decoder on a downscaled offscreen canvas, for browsers without BarcodeDetector. */
async function createJsDecoder(): Promise<(video: HTMLVideoElement) => string | null> {
  const { default: jsQR } = await import('jsqr');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return video => {
    if (!ctx || video.readyState < 2) return null;
    const { width, height } = frameSize(video.videoWidth, video.videoHeight);
    if (!width || !height) return null;
    canvas.width = width;
    canvas.height = height;
    ctx.drawImage(video, 0, 0, width, height);
    const img = ctx.getImageData(0, 0, width, height);
    return jsQR(img.data, width, height, { inversionAttempts: 'dontInvert' })?.data ?? null;
  };
}

export default function RedeemPage() {
  const { organizationId, isTourOrg, businessType } = usePartner();
  const [manual, setManual] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RedeemResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const mode = useSyncExternalStore(() => () => {}, detectMode, () => 'none' as const);
  const cameraSupported = mode !== 'none';
  const [cameraMsg, setCameraMsg] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const busyRef = useRef(false);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    setScanning(false);
    setCameraMsg(null);
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  const redeem = useCallback(async (raw: string) => {
    if (busyRef.current) return;
    setResult(null);
    if (!organizationId) {
      setError('Önce bir işletme seçin.');
      return;
    }
    if (!isRedeemCode(raw)) {
      setError(redeemErrorMessage('INVALID_VOUCHER', undefined, null, businessType));
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await redeemCode<RedeemResult>(organizationId, raw);
      setResult(res.data);
      setManual('');
    } catch (err) {
      if (err instanceof ApiError) setError(redeemErrorMessage(err.code, err.message, err.body, businessType));
      else setError(redeemErrorMessage(null));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [organizationId, businessType]);

  const startCamera = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const detector = createDetector();
      const decodeJs = detector ? null : await createJsDecoder();
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setScanning(true);
      setError(null);
      setCameraMsg(CAMERA_TEXT.active);
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      const tick = async () => {
        if (!streamRef.current) return;
        try {
          const values = detector ? (await detector.detect(video)).map(c => c.rawValue) : [decodeJs?.(video) ?? ''];
          const hit = values.find(v => parseVoucherPayload(v));
          if (hit) {
            stopCamera();
            await redeem(hit);
            return;
          }
        } catch {
          // frame not ready, keep scanning
        }
        setTimeout(tick, scanIntervalMs());
      };
      void tick();
    } catch (err) {
      stopCamera();
      setError(cameraErrorText(err instanceof Error ? err.name : undefined));
    }
  }, [redeem, stopCamera]);

  return (
    <div className="space-y-space-md max-w-xl">
      <PageHeader title="QR Okut" />

      <Section title="Kamera">
        {cameraSupported ? (
          <div className="space-y-2">
            <video ref={videoRef} className={scanning ? 'w-full rounded-xl bg-inverse-surface' : 'hidden'} muted playsInline />
            <p role="status" aria-live="polite" className={cameraMsg ? 'text-sm text-on-surface' : 'sr-only'}>{cameraMsg ?? ''}</p>
            {scanning ? (
              <Button variant="secondary" icon="videocam_off" onClick={stopCamera}>Kamerayı kapat</Button>
            ) : (
              <Button icon="qr_code_scanner" onClick={() => void startCamera()} disabled={busy || !organizationId}>Kamerayla okut</Button>
            )}
          </div>
        ) : (
          <p className="text-sm text-on-surface-variant">{CAMERA_TEXT.none}</p>
        )}
      </Section>

      <Section title="Kod ile">
        <form className="space-y-3" onSubmit={e => { e.preventDefault(); void redeem(manual); }}>
          <Field label="QR kodu okutun veya kısa kodu yazın">
            <input value={manual} onChange={e => setManual(e.target.value)} autoComplete="off" spellCheck={false}
              placeholder="ABCD-EFGH" autoCapitalize="characters" data-testid="redeem-code"
              className={`${inputClass} num`} />
          </Field>
          <Button type="submit" disabled={busy} blocked={firstProblem([[organizationId, 'İşletme yükleniyor, birkaç saniye sonra yeniden deneyin.'], [manual.trim(), 'Kodu yazın.']])}>
            {busy ? 'Kontrol ediliyor...' : 'Kodu kullan'}
          </Button>
        </form>
      </Section>

      {error && (
        <p role="alert" className="rounded-xl bg-error-container p-3 text-sm text-on-error-container">{error}</p>
      )}
      {result && (
        <div role="status" className="rounded-xl bg-tertiary-container p-4 text-on-tertiary-container space-y-1">
          <p className="font-semibold">{isTourOrg ? 'Bilet okutuldu, katılımcı tura katılabilir' : 'Kod kullanıldı'}</p>
          <p className="text-sm">{displayItemText(result.description)}</p>
          {!isTourOrg && guestLine(result.guestFirstName, result.guestLastName, result.adults, result.childrenCount) && (
            <p className="text-sm">{guestLine(result.guestFirstName, result.guestLastName, result.adults, result.childrenCount)}</p>
          )}
          {result.amountReleased != null && (
            <p className="text-lg font-bold">
              {new Intl.NumberFormat('tr-TR', { style: 'currency', currency: result.currency }).format(result.amountReleased)} işletmeye aktarıldı
            </p>
          )}
          {result.notice && <p className="text-sm font-semibold">{result.notice}</p>}
          <p className="text-xs">{new Date(result.redeemedAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}</p>
        </div>
      )}
      {result?.bus && <BusScanResult bus={result.bus} />}
      {result?.rentalId && organizationId && <PickupValuesForm key={result.voucherId} organizationId={organizationId} rentalId={result.rentalId} />}
      {result?.rentalId && organizationId && (
        <PickupPhotosCard key={`ph-${result.voucherId}`} ids={[]}
          upload={async f => (await carReturnApi.uploadPickupPhoto(organizationId, result.rentalId as string, f)).data}
          loadPhoto={p => carReturnApi.photo(organizationId, result.rentalId as string, p)} />
      )}
    </div>
  );
}
