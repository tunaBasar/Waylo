/** Pure helpers for the QR scanner on /partner/redeem. */

export type ScanMode = 'native' | 'js' | 'none';

/** native: BarcodeDetector, js: jsQR on canvas frames, none: no camera API at all. */
export function scanMode(hasBarcodeDetector: boolean, hasGetUserMedia: boolean): ScanMode {
  if (!hasGetUserMedia) return 'none';
  return hasBarcodeDetector ? 'native' : 'js';
}

export const MAX_FRAME_SIDE = 640;

/** Downscaled canvas size so the longest side is at most max (never upscales). */
export function frameSize(width: number, height: number, max: number = MAX_FRAME_SIDE): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 };
  const longest = Math.max(width, height);
  if (longest <= max) return { width: Math.round(width), height: Math.round(height) };
  const k = max / longest;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/** Delay between scans for the given rate, about 7 per second by default. */
export function scanIntervalMs(perSecond = 7): number {
  return perSecond > 0 ? Math.round(1000 / perSecond) : 1000;
}

/** True when enough time has passed since the last scan. */
export function scanDue(lastAt: number, now: number, intervalMs: number = scanIntervalMs()): boolean {
  return now - lastAt >= intervalMs;
}

export const CAMERA_TEXT = {
  active: 'Kamera açık. QR kodu çerçeveye getirin.',
  denied: 'Kamera izni verilmedi. Kodu elle yazabilirsiniz.',
  unavailable: 'Kameraya erişilemedi. Kodu elle yazabilirsiniz.',
  none: 'Bu tarayıcıda kamera kullanılamıyor. Kodu elle yazabilirsiniz.',
} as const;

/** Maps a getUserMedia error name to the Turkish message. */
export function cameraErrorText(name: string | undefined): string {
  return name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError'
    ? CAMERA_TEXT.denied
    : CAMERA_TEXT.unavailable;
}
