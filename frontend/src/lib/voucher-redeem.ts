/**
 * SHORT-CODE-CONTRACT 2/3: one redeem call for the scan page, the conductor's boarding page and the car desk card.
 * The server takes the QR payload (WAYLO1:...) or the 8-sign short code in the same field.
 */
import { api } from './api';
import { parseVoucherPayload } from './voucher';

/** The QR payload, or 8 signs of the short-code alphabet after removing spaces and dashes (any case). */
export function isRedeemCode(raw: string | null | undefined): boolean {
  if (!raw) return false;
  if (parseVoucherPayload(raw)) return true;
  return /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/.test(raw.replace(/[\s-]/g, '').toUpperCase());
}

export function redeemCode<T>(organizationId: string, raw: string, extra?: { pickupOdometer?: number | null; pickupFuel?: number | null }) {
  return api.post<T>(`/api/partner/organizations/${encodeURIComponent(organizationId)}/vouchers/redeem`,
    { payload: raw.trim(), ...(extra ?? {}) });
}
