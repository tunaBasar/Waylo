/**
 * z1/z2/z3 01.01.2027: staff and owners land on their panel after sign-in instead of the customer home. Only when no
 * ?next= (or saved destination) was given, and only for a non-admin with an ACTIVE membership. Any failure keeps the
 * normal landing, so sign-in never waits on or breaks because of this.
 */
export async function panelLanding(apiBase: string, token: string, role: string, target: string | null | undefined,
                                   landing: string): Promise<string> {
  if (target || role === 'ADMIN' || landing !== '/') return landing;
  try {
    const res = await fetch(`${apiBase}/api/me/memberships`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return landing;
    const body = await res.json() as { data?: { status?: string }[] | null };
    if (!hasActiveMembership(body.data)) return landing;
    // z3 #7 (hog): a person who also buys as a customer keeps the customer home; only a pure work account goes to work
    const orders = await fetch(`${apiBase}/api/orders`, { headers: { Authorization: `Bearer ${token}` } });
    if (!orders.ok) return '/partner';
    const list = (await orders.json() as { data?: unknown[] | null }).data;
    return Array.isArray(list) && list.length > 0 ? landing : '/partner';
  } catch {
    return landing;
  }
}

export function hasActiveMembership(list: { status?: string }[] | null | undefined): boolean {
  return Array.isArray(list) && list.some(m => m?.status === 'ACTIVE');
}
