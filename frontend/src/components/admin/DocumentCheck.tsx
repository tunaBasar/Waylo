'use client';

import { useEffect, useState } from 'react';
import { adminApi, type AdminOrganization } from '@/lib/admin';
import type { DocumentCheckRow } from '@/lib/document-check';

/** w1-operasyon-5 (6): the application lines beside the preview as a tick list (shared by all document reviews). */
export function DocumentCheckList({ rows, ticked, onTick, idPrefix, message }: {
  rows: DocumentCheckRow[]; ticked: ReadonlySet<string>; onTick: (key: string, on: boolean) => void; idPrefix: string; message?: string | null;
}) {
  return (
    <fieldset className="space-y-1 rounded-lg border border-outline-variant p-3 text-sm" data-testid="document-check">
      <legend className="px-1 font-semibold text-on-surface">Belgeyle karşılaştırın (başvuruda yazan)</legend>
      {rows.map(r => (
        <label key={r.key} className="flex min-h-11 items-center gap-2 text-on-surface">
          <input id={`${idPrefix}-${r.key}`} type="checkbox" checked={ticked.has(r.key)} onChange={e => onTick(r.key, e.target.checked)} />
          <span>{r.label}: <span className="break-words font-semibold">{r.value}</span></span>
        </label>
      ))}
      {message && <p role="alert" className="text-error">{message}</p>}
    </fieldset>
  );
}


/** The applications (name, legal type, owner) by organization id, loaded once per page; missing ones read "Başvuruda yok". */
export function useAdminOrganizations(): Map<string, AdminOrganization> {
  const [map, setMap] = useState<Map<string, AdminOrganization>>(new Map());
  useEffect(() => {
    let alive = true;
    adminApi.organizations('ALL').then(r => { if (alive) setMap(new Map((r.data ?? []).map(o => [o.id, o]))); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return map;
}
