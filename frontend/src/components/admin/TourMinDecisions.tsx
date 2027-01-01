'use client';

/**
 * Admin list of tour departures whose minimum decision day is due or overdue (DECISIONS-3112 8.4): the agency has to
 * say "yine de yap" or cancel. Read only here; the contact comes from the organization list.
 */
import { useEffect, useState } from 'react';
import { adminApi, type AdminOrganization } from '@/lib/admin';
import { minDecisionApi } from '@/lib/tour-min-decisions-api';
import { contactLine, decisionLine, sortDecisions, type MinDecision } from '@/lib/tour-min-decisions';
import { DataTable, EmptyState, Section, StatusChip } from '@/components/panel';

export function TourMinDecisions() {
  const [rows, setRows] = useState<MinDecision[] | null>(null);
  const [orgs, setOrgs] = useState<Record<string, AdminOrganization>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    minDecisionApi.list().then(r => { if (alive) setRows(sortDecisions(r.data ?? [])); })
      .catch(() => { if (alive) { setRows([]); setError('Karar bekleyen kalkışlar yüklenemedi.'); } });
    adminApi.organizations('ALL').then(r => { if (alive) setOrgs(Object.fromEntries((r.data ?? []).map(o => [o.id, o]))); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  return (
    <Section id="karar" title="Karar günü gelen kalkışlar"
      description="En az katılımcıya ulaşmamış kalkışlar. Acente karar gününde kalkışı yine de yapmalı veya iptal etmeli.">
      {error && <p role="alert" className="mb-2 rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      <DataTable<MinDecision> caption="Karar günü gelen kalkışlar" rows={rows ?? []} loading={rows === null} rowKey={r => r.departureId}
        empty={<EmptyState bare icon="event_available" title="Karar bekleyen kalkış yok." />}
        columns={[
          { key: 'tour', header: 'Tur', primary: true, cell: r => (
            <span className="block">
              <span className="block font-semibold">{r.tourTitle}</span>
              <span className="block text-xs font-normal text-on-surface-variant">{r.agencyName}</span>
            </span>
          ) },
          { key: 'when', header: 'Kalkış', cell: r => <span className="num">{decisionLine(r).when}</span> },
          { key: 'sold', header: 'Satılan', cell: r => <span className="num">{decisionLine(r).sold}</span> },
          { key: 'decision', header: 'Karar', cell: r => (
            <StatusChip tone={r.overdue ? 'error' : 'warning'}>{decisionLine(r).decision}</StatusChip>
          ) },
          { key: 'contact', header: 'Acente iletişim', cell: r => <span className="text-sm">{contactLine(orgs[r.organizationId])}</span> },
        ]} />
    </Section>
  );
}
