'use client';

/** Resolves user ids (reviewers, customers) to "name" and e-mail with one request per 100 new ids (5.6, 5.7). */
import { useEffect, useMemo, useState } from 'react';
import { adminApi, type AdminUser } from '@/lib/admin';

export function useUsers(ids: (string | null | undefined)[]): Record<string, AdminUser> {
  const key = useMemo(() => Array.from(new Set(ids.filter((x): x is string => !!x))).sort().join(','), [ids]);
  const [users, setUsers] = useState<Record<string, AdminUser>>({});

  useEffect(() => {
    if (!key) return;
    const missing = key.split(',').filter(id => !(id in users));
    if (missing.length === 0) return;
    let cancelled = false;
    const chunks: string[][] = [];
    for (let i = 0; i < missing.length; i += 100) chunks.push(missing.slice(i, i + 100));
    void Promise.allSettled(chunks.map(c => adminApi.usersByIds(c))).then(results => {
      if (cancelled) return;
      const found: Record<string, AdminUser> = {};
      results.forEach((r, i) => {
        if (r.status !== 'fulfilled') return;
        for (const u of r.value.data ?? []) found[u.id] = u;
        // asked but not returned: the account no longer exists, the row is still listed (5.6)
        for (const id of chunks[i]) if (!found[id]) found[id] = { id, email: '', fullName: '', role: 'USER', verified: false, deletedAt: 'unknown' };
      });
      setUsers(prev => ({ ...prev, ...found }));
    });
    return () => { cancelled = true; };
    // users is read only to skip known ids, a change of it must not refetch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return users;
}

/** "Ad Soyad" of a user, the e-mail when the name is empty, "Silinmiş hesap" for a deleted account, null when not loaded. */
export function userLabel(users: Record<string, AdminUser>, id: string | null | undefined): string | null {
  if (!id) return null;
  const u = users[id];
  if (!u) return null;
  if (u.deletedAt) return 'Silinmiş hesap';
  return u.fullName?.trim() || u.email || null;
}

/** "Ad Soyad · e-posta" of a customer, "Silinmiş hesap" for a deleted account, "-" while loading. */
export function customerLine(users: Record<string, AdminUser>, id: string | null | undefined): string {
  if (!id) return '-';
  const u = users[id];
  if (!u) return '-';
  if (u.deletedAt) return 'Silinmiş hesap';
  return [u.fullName?.trim(), u.email].filter(Boolean).join(' · ') || '-';
}
