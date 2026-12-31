'use client';

/**
 * "Bu numara {n} işletmede daha var: {adlar}" next to a tax certificate (PERSONA-FIXES-CONTRACT 5.3). Asks the hotel,
 * car and bus services; a warning only, a chain may use one number. A service that fails is skipped silently, the
 * note then counts only what was answered. One request per number and service per page load.
 */
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { numberUsageWarning, otherOrganizations, type NumberUsage as Usage } from '@/lib/admin-review';

type Service = 'hotel' | 'car' | 'bus';

const cache = new Map<string, Promise<Usage[]>>();

function usage(number: string): Promise<Usage[]> {
  const key = number.trim();
  let p = cache.get(key);
  if (!p) {
    const services: Service[] = ['hotel', 'car', 'bus'];
    p = Promise.allSettled(services.map(s =>
      api.get<Usage[]>(`/api/admin/${s}-documents/number-usage?number=${encodeURIComponent(key)}`)))
      .then(results => results.flatMap(r => (r.status === 'fulfilled' ? r.value.data ?? [] : [])));
    cache.set(key, p);
  }
  return p;
}

export function NumberUsageNote({ number, organizationId }: { number: string; organizationId: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void usage(number).then(rows => { if (!cancelled) setText(numberUsageWarning(otherOrganizations(rows, organizationId))); });
    return () => { cancelled = true; };
  }, [number, organizationId]);
  if (!text) return null;
  return (
    <span className="mt-0.5 flex items-start gap-1 text-xs font-normal text-on-tertiary-container">
      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">warning</span>
      <span>{text}</span>
    </span>
  );
}
