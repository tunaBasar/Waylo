/**
 * SHORT-CODE-CONTRACT (D140): the 8-sign voucher code, shown as "ABCD-EFGH" under the QR for typing by hand.
 * Import-free; the app keeps the same file (mobile/src/features/orders/shortCode.ts).
 */
export function formatShortCode(code: string | null | undefined): string | null {
  if (!code || !/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/.test(code)) return null;
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}
