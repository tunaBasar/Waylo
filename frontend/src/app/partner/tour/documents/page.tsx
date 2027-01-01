'use client';

/** DECISIONS-3112 8.1 agency documents: TÜRSAB belgesi and vergi levhası, reviewed by Waylo. */
import { useCallback, useEffect, useState } from 'react';
import { DocumentUploadTile } from '@/components/partner/DocumentUploadTile';
import { LoadingRows, PageHeader } from '@/components/panel';
import { ErrorNotice } from '@/components/packages/panel/Dialogs';
import { docStateOf } from '@/lib/org-application';
import { usePartner } from '@/lib/partner-context';
import { AGENCY_DOC_LABEL, partnerTourApi, tourErrorText, type AgencyDocType, type AgencyDocument } from '@/lib/tours';

const TYPES: AgencyDocType[] = ['TURSAB_CERTIFICATE', 'TAX_CERTIFICATE'];
const HINT: Record<AgencyDocType, string> = {
  TURSAB_CERTIFICATE: 'Belge numaranız tur sayfalarında müşterilere gösterilir.',
  TAX_CERTIFICATE: 'Vergi numarası 10 haneli olmalıdır.',
};

export default function TourDocumentsPage() {
  const { organizationId } = usePartner();
  const [docs, setDocs] = useState<AgencyDocument[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!organizationId) return;
    try {
      setDocs((await partnerTourApi.documents(organizationId)).data ?? []);
      setError(null);
    } catch (e) {
      setDocs([]);
      setError(tourErrorText(e, 'Belgeler yüklenemedi.'));
    }
  }, [organizationId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount and organization change
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader title="Belgeler" subtitle="Belgeleriniz Waylo ekibi tarafından incelenir. Turlarınız onaylı TÜRSAB belgesiyle yayına alınır." />
      <ErrorNotice text={error} />
      {docs === null ? <LoadingRows /> : (
        <ul className="grid gap-4 md:grid-cols-2">
          {TYPES.map(t => {
            const s = docStateOf(t, docs);
            const current = docs.find(d => d.type === t);
            return (
              <DocumentUploadTile key={t} docType={t} title={AGENCY_DOC_LABEL[t]} hint={HINT[t]} state={s.state} rejectReason={s.rejectReason}
                detail={current ? `${current.fileName}, belge no ${current.documentNumber}` : null}
                onUpload={async up => {
                  if (!organizationId) return;
                  try {
                    await partnerTourApi.uploadDocument(organizationId, { file: up.file, type: t, documentNumber: up.documentNumber, validUntil: up.validUntil });
                  } catch (e) {
                    throw new Error(tourErrorText(e, 'Belge yüklenemedi.'));
                  }
                  await load();
                }} />
            );
          })}
        </ul>
      )}
    </div>
  );
}
