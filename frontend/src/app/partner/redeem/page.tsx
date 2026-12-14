'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api, ApiError } from '@/lib/api';
import { usePartner } from '@/lib/partner-context';
import { parseVoucherPayload, redeemErrorMessage } from '@/lib/voucher';
import { displayItemText } from '@/lib/order-text';
import { guestLine } from '@/lib/guest';
import { Button, Field, PageHeader, Section, inputClass } from '@/components/panel';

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
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}

function createDetector(): BarcodeDetectorLike | null {
  const Ctor = (globalThis as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
  return Ctor ? new Ctor({ formats: ['qr_code'] }) : null;
}

function detectCamera(): boolean {
  return createDetector() !== null && !!navigator.mediaDevices?.getUserMedia;
}

export default function RedeemPage() {
  const { organizationId } = usePartner();
  const [manual, setManual] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RedeemResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const cameraSupported = useSyncExternalStore(() => () => {}, detectCamera, () => false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const busyRef = useRef(false);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    setScanning(false);
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  const redeem = useCallback(async (raw: string) => {
    if (busyRef.current) return;
    setResult(null);
    if (!organizationId) {
      setError('Önce bir işletme seçin.');
      return;
    }
    if (!parseVoucherPayload(raw)) {
      setError(redeemErrorMessage('INVALID_VOUCHER'));
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<RedeemResult>(
        `/api/partner/organizations/${encodeURIComponent(organizationId)}/vouchers/redeem`,
        { payload: raw.trim() },
      );
      setResult(res.data);
      setManual('');
    } catch (err) {
      if (err instanceof ApiError) setError(redeemErrorMessage(err.code, err.message, err.body));
      else setError(redeemErrorMessage(null));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [organizationId]);

  const startCamera = useCallback(async () => {
    const detector = createDetector();
    if (!detector) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setScanning(true);
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      const tick = async () => {
        if (!streamRef.current) return;
        try {
          const codes = await detector.detect(video);
          const hit = codes.map(c => c.rawValue).find(v => parseVoucherPayload(v));
          if (hit) {
            stopCamera();
            await redeem(hit);
            return;
          }
        } catch {
          // frame not ready, keep scanning
        }
        setTimeout(tick, 250);
      };
      void tick();
    } catch {
      setError('Kameraya erişilemedi. Kodu aşağıya yapıştırabilirsiniz.');
      stopCamera();
    }
  }, [redeem, stopCamera]);

  return (
    <div className="space-y-space-md max-w-xl">
      <PageHeader title="QR Okut" />

      <Section title="Kamera">
        {cameraSupported ? (
          <div className="space-y-2">
            <video ref={videoRef} className={scanning ? 'w-full rounded-xl bg-inverse-surface' : 'hidden'} muted playsInline />
            {scanning ? (
              <Button variant="secondary" icon="videocam_off" onClick={stopCamera}>Kamerayı kapat</Button>
            ) : (
              <Button icon="qr_code_scanner" onClick={() => void startCamera()} disabled={busy || !organizationId}>Kamerayla okut</Button>
            )}
          </div>
        ) : (
          <p className="text-xs text-on-surface-variant">Bu tarayıcı kamera ile QR okumayı desteklemiyor, kodu yapıştırın.</p>
        )}
      </Section>

      <Section title="Kod ile">
        <form className="space-y-3" onSubmit={e => { e.preventDefault(); void redeem(manual); }}>
          <Field label="Kupon kodu (WAYLO1:...)">
            <input value={manual} onChange={e => setManual(e.target.value)} autoComplete="off" spellCheck={false}
              className={`${inputClass} num`} />
          </Field>
          <Button type="submit" disabled={busy || !manual.trim() || !organizationId}>
            {busy ? 'Kontrol ediliyor...' : 'Kuponu kullan'}
          </Button>
        </form>
      </Section>

      {error && (
        <p role="alert" className="rounded-xl bg-error-container p-3 text-sm text-on-error-container">{error}</p>
      )}
      {result && (
        <div role="status" className="rounded-xl bg-tertiary-container p-4 text-on-tertiary-container space-y-1">
          <p className="font-semibold">Kupon kullanıldı</p>
          <p className="text-sm">{displayItemText(result.description)}</p>
          {guestLine(result.guestFirstName, result.guestLastName, result.adults, result.childrenCount) && (
            <p className="text-sm">{guestLine(result.guestFirstName, result.guestLastName, result.adults, result.childrenCount)}</p>
          )}
          {result.amountReleased != null && (
            <p className="text-lg font-bold">
              {new Intl.NumberFormat('tr-TR', { style: 'currency', currency: result.currency }).format(result.amountReleased)} işletmeye aktarıldı
            </p>
          )}
          <p className="text-xs">{new Date(result.redeemedAt).toLocaleString('tr-TR')}</p>
        </div>
      )}
    </div>
  );
}
