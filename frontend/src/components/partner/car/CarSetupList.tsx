'use client';

/** s2-3: the car set-up list on the partner start page, only with what is really missing; hidden when complete. */
import { useEffect, useState } from 'react';
import { Card, PageHeader } from '@/components/partner/ui';
import { documentTypeLabel, partnerCarApi } from '@/lib/partner-car';
import { carSetupSteps, type SetupStep } from '@/lib/car-setup';
import { todayInIstanbul } from '@/lib/istanbul-time';

export function CarSetupList({ organizationId }: { organizationId: string }) {
  const [steps, setSteps] = useState<SetupStep[] | null>(null);
  useEffect(() => {
    let alive = true;
    Promise.all([
      partnerCarApi.status(organizationId), partnerCarApi.branches(organizationId), partnerCarApi.vehicles(organizationId),
      partnerCarApi.documents(organizationId), partnerCarApi.rates(organizationId),
    ]).then(([st, br, ve, docs, rates]) => {
      if (!alive) return;
      setSteps(carSetupSteps({
        missingOrgDocuments: st.data?.missingOrgDocuments ?? [], branches: (br.data ?? []).length,
        vehicles: ve.data ?? [], documents: docs.data ?? [], rates: (rates.data ?? []).length, today: todayInIstanbul(),
      }, documentTypeLabel));
    }).catch(() => { if (alive) setSteps(null); });
    return () => { alive = false; };
  }, [organizationId]);
  if (!steps || steps.length === 0) return null;
  return (
    <section className="space-y-space-sm" data-testid="car-next-steps">
      <PageHeader title="Araç kiralama" subtitle="Satışa açılmak için eksik kalanları tamamlayın" />
      <Card className="p-4 text-sm">
        <ol className="list-decimal space-y-1 pl-5 text-on-surface">
          {steps.map(s => <li key={s.title}><a className="underline" href={s.href}>{s.title}</a>: {s.text}</li>)}
        </ol>
      </Card>
    </section>
  );
}
