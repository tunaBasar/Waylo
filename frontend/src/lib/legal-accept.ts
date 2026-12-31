import { api } from './api';
import { LEGAL_DOC_VERSION } from './legal-texts';

/** DECISIONS-3112 6.4: one stored acceptance of the order documents (V34). */
export interface LegalAcceptance {
  id: string; orderId: string; shareId: string | null; userId: string; documentVersion: string; channel: 'WEB' | 'APP'; acceptedAt: string;
}

const path = (orderId: string) => `/api/orders/${encodeURIComponent(orderId)}/legal-acceptance`;

export const legalAcceptApi = {
  /** Idempotent; shareId for a split share, omitted for the whole order. */
  accept: (orderId: string, shareId?: string | null) =>
    api.post<LegalAcceptance>(path(orderId), { documentVersion: LEGAL_DOC_VERSION, channel: 'WEB', shareId: shareId ?? null }),
  mine: (orderId: string) => api.get<LegalAcceptance[]>(path(orderId)),
};

/** The server refusal when waylo.legal.require-acceptance is on. */
export const LEGAL_ACCEPTANCE_REQUIRED_CODE = 'LEGAL_ACCEPTANCE_REQUIRED';
