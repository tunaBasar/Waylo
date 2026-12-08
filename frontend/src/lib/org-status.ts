import type { OrgStatus } from './admin';

/** Filter chips of the admin organisations page. "Arşiv" lists the memberless Waylo Arşiv organisation (D76). */
export const ORG_STATUSES: Array<{ key: OrgStatus; label: string }> = [
  { key: 'PENDING', label: 'Onay bekleyen' },
  { key: 'ACTIVE', label: 'Aktif' },
  { key: 'SUSPENDED', label: 'Askıya alınmış' },
  { key: 'ARCHIVED', label: 'Arşiv' },
];

export const ORG_TONE: Record<OrgStatus, 'success' | 'warning' | 'error' | 'neutral'> = {
  ACTIVE: 'success', PENDING: 'warning', SUSPENDED: 'error', ARCHIVED: 'neutral',
};

/** Approve and suspend buttons: archived organisations offer no action. */
export function orgActions(status: OrgStatus): { approve: boolean; suspend: boolean } {
  return { approve: status === 'PENDING', suspend: status === 'PENDING' || status === 'ACTIVE' };
}
