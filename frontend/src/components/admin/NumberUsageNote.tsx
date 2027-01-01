'use client';

/**
 * Under a tax certificate number (PERSONA-FIXES-CONTRACT 5.3, w1-operasyon 01.01.2027): which number it is (10 digit
 * VKN or 11 digit T.C. kimlik number of a sole trader) and "Bu numara {n} işletmede daha var: {adlar}". The usage asks
 * the hotel, car and bus services and the agency documents of the tour service; a warning only, a chain may use one
 * number. A source that fails is skipped silently, the note then counts only what was answered. One request per
 * number and source per page load.
 */
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { adminApi } from '@/lib/admin';
import { adminTourApi } from '@/lib/tours';
import { numberUsageWarning, otherOrganizations, taxNumberKind, type NumberUsage as Usage } from '@/lib/admin-review';

type Service = 'hotel' | 'car' | 'bus';

const cache = new Map<string, Promise<Usage[]>>();
let agencyRowsWithNumbers: Promise<{ organizationId: string; organizationName: string | null; number: string }[]> | null = null;

/** The tour service has no number-usage endpoint: its agency tax certificates, named from the organization list. */
function agencyUsage(number: string): Promise<Usage[]> {
  agencyRowsWithNumbers ??= Promise.all([
    adminTourApi.documents().then(r => r.data ?? []),
    adminApi.organizations('ALL').then(r => r.data ?? [], () => []),
  ]).then(([docs, orgs]) => {
    const names = new Map(orgs.map(o => [o.id, o.name]));
    return docs.filter(d => d.type === 'TAX_CERTIFICATE' && d.documentNumber)
      .map(d => ({ organizationId: d.organizationId, organizationName: names.get(d.organizationId) ?? null, number: d.documentNumber.trim() }));
  });
  return agencyRowsWithNumbers.then(rows => rows.filter(r => r.number === number));
}

function usage(number: string): Promise<Usage[]> {
  const key = number.trim();
  let p = cache.get(key);
  if (!p) {
    const services: Service[] = ['hotel', 'car', 'bus'];
    p = Promise.allSettled([
      ...services.map(s => api.get<Usage[]>(`/api/admin/${s}-documents/number-usage?number=${encodeURIComponent(key)}`).then(r => r.data ?? [])),
      agencyUsage(key),
    ]).then(results => results.flatMap(r => (r.status === 'fulfilled' ? r.value : [])));
    cache.set(key, p);
  }
  return p;
}

export function NumberUsageNote({ number, organizationId }: { number: string; organizationId: string }) {
  const [text, setText] = useState<string | null>(null);
  const kind = taxNumberKind(number);
  useEffect(() => {
    let cancelled = false;
    void usage(number).then(rows => { if (!cancelled) setText(numberUsageWarning(otherOrganizations(rows, organizationId))); });
    return () => { cancelled = true; };
  }, [number, organizationId]);
  return (
    <>
      {kind && (
        <span className={`mt-0.5 block text-xs font-normal ${kind.tone === 'warn' ? 'text-error' : 'text-on-surface-variant'}`} data-testid="tax-number-kind">
          {kind.text}
        </span>
      )}
      {text && (
        <span className="mt-0.5 flex items-start gap-1 text-xs font-normal text-on-tertiary-container">
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">warning</span>
          <span>{text}</span>
        </span>
      )}
    </>
  );
}
