/** True when the organization status or submission of any membership differs (the pending-application refresh). */
export function membershipStatusChanged(
  before: { organizationId: string; organizationStatus: string; submittedAt?: string | null }[],
  after: { organizationId: string; organizationStatus: string; submittedAt?: string | null }[],
): boolean {
  if (before.length !== after.length) return true;
  const sig = (l: typeof before) => l.map(m => `${m.organizationId}:${m.organizationStatus}:${m.submittedAt ?? ''}`).sort().join('|');
  return sig(before) !== sig(after);
}
