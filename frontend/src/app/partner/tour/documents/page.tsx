'use client';

/** DECISIONS-3112 8.1 agency documents: TÜRSAB belgesi and vergi levhası, reviewed by Waylo. */
import { useCallback, useEffect, useState } from 'react';
import { DocumentUploadTile } from '@/components/partner/DocumentUploadTile';
import { LoadingRows, PageHeader } from '@/components/panel';
import { ErrorNotice } from '@/components/packages/panel/Dialogs';
import { docStateOf } from '@/lib/org-application';
import { usePartner } from '@/lib/partner-context';
import { AGENCY_DOC_LABEL, istanbulToday, partnerTourApi, tourErrorText, type AgencyDocType, type AgencyDocument } from '@/lib/tours';
import { InsuranceUploadTile } from '@/components/partner/InsuranceUploadTile';
import { hasValidPolicy } from '@/components/partner/InsuranceReminder';
import { INSURANCE_GRACE_UNTIL } from '@/lib/tour-trust';

function policyDetail(docs: AgencyDocument[]): string | null {
  const p = docs.find(d => d.type === 'PACKAGE_TOUR_INSURANCE');
  if (!p) return null;
  const day = (s?: string | null) => (s ? s.split('-').reverse().join('.') : '');
  return `${p.insurer ?? ''}, poliçe no ${p.documentNumber}, ${day(p.validFrom)}-${day(p.validUntil)}`;
}

const TYPES: AgencyDocType[] = ['TURSAB_CERTIFICATE', 'TAX_CERTIFICATE'];
const HINT: Partial<Record<AgencyDocType, string>> = {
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
      <PageHeader title="Belgeler" subtitle="Belgeleriniz Waylo ekibi tarafından incelenir. Turlarınız onaylı TÜRSAB belgesi ve zorunlu paket tur sigortasıyla yayına alınır." />
      <ErrorNotice text={error} />
      {docs !== null && !hasValidPolicy(docs, istanbulToday()) && (
        <p role="status" className="rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container" data-testid="insurance-reminder">
          Zorunlu paket tur sigortanızı yükleyin. Yeni turlar poliçe onaylanmadan yayına alınmaz. Yayındaki turlarınız{' '}
          {INSURANCE_GRACE_UNTIL.split('-').reverse().join('.')} tarihine kadar satışta kalır, bu tarihten sonra onaylı ve geçerli poliçe olmadan satış durur.
        </p>
      )}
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
          <InsuranceUploadTile state={docStateOf('PACKAGE_TOUR_INSURANCE', docs).state} rejectReason={docStateOf('PACKAGE_TOUR_INSURANCE', docs).rejectReason}
            detail={policyDetail(docs)}
            onUpload={async up => {
              if (!organizationId) return;
              try {
                await partnerTourApi.uploadDocument(organizationId, { file: up.file, type: 'PACKAGE_TOUR_INSURANCE', documentNumber: up.policyNumber,
                  validUntil: up.validUntil, validFrom: up.validFrom, insurer: up.insurer });
              } catch (e) {
                throw new Error(tourErrorText(e, 'Poliçe yüklenemedi.'));
              }
              await load();
            }} />
        </ul>
      )}
    </div>
  );
}
