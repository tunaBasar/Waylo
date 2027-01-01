'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { useToast } from '@/components/Toast';
import { DocumentUploadTile, type TileUpload } from '@/components/partner/DocumentUploadTile';
import { IndividualListingsNotice } from '@/components/partner/IndividualListingsNotice';
import { Button, Card, Field, LoadingRows, PageHeader, StatusPill, focusRing, inputClass } from '@/components/partner/ui';

const PRIMARY_LINK = cn('inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover active:bg-primary-pressed', focusRing);
import { partnerApi, type BusinessType, type Membership, type PartnerHotel } from '@/lib/partner';
import { partnerCarApi, type OrgDocumentType } from '@/lib/partner-car';
import { partnerBusApi, type BusDocType } from '@/lib/bus';
import { partnerTourApi, type AgencyDocType } from '@/lib/tours';
import {
  hotelDocumentsApi, requirementTitle, REQUIREMENT_STATE_LABEL, REQUIREMENT_STATE_TONE, TOURISM_CERTIFICATE_HINT,
  type HotelDocumentType, type RequirementState,
} from '@/lib/hotel-documents';
import {
  APPROVAL_SEQUENCE, BUSINESS_TYPE_INFO, BUSINESS_TYPE_LABEL, EMPTY_COMPANY, EMPTY_FACILITY, LEGAL_TYPE_LABEL, STEP_HINT, STEP_LABEL,
  applicationBody, applicationView, docStateOf, documentsUploaded, formatSubmittedDate, nextStep, organizationApplicationApi, previousStep,
  resumeStep, STAR_OPTIONS, stepCounterText, stepsFor, validateCompany, validateFacility, wizardDocDefs, WRITE_TO_WAYLO_ACTION, WRITE_TO_WAYLO_PATH,
  type CompanyErrors, type CompanyForm, type FacilityErrors, type FacilityForm, type WizardStep,
} from '@/lib/org-application';

interface DocRow {
  key: string;
  type: string;
  label: string;
  hint?: string;
  hotelId: string | null;
  state: RequirementState;
  rejectReason: string | null;
  needsDate: boolean;
  dateOptional: boolean;
}

interface OrgRef { id: string; legalType: CompanyForm['legalType'] }

const TYPE_ICON: Record<BusinessType, string> = { HOTEL: 'hotel', CAR_RENTAL: 'directions_car', BUS: 'directions_bus', TRAVEL_AGENCY: 'tour' };
const TYPE_BLURB: Record<BusinessType, string> = {
  HOTEL: 'Pansiyon, butik otel, apart veya hostel',
  CAR_RENTAL: 'Şirket veya şahıs olarak araç kiralayan işletmeler',
  BUS: 'Şehirlerarası yolcu taşımacılığı yapan firmalar',
  TRAVEL_AGENCY: 'Paket tur düzenleyen TÜRSAB üyesi acenteler',
};

async function loadDocRows(orgId: string, type: BusinessType, legalType: CompanyForm['legalType']): Promise<DocRow[]> {
  if (type === 'HOTEL') {
    const res = await hotelDocumentsApi.status(orgId);
    return (res.data.requirements ?? []).map(r => ({
      key: `${r.type}:${r.hotelId ?? ''}`, type: r.type, label: requirementTitle(r),
      hint: r.type === 'TOURISM_CERTIFICATE' ? TOURISM_CERTIFICATE_HINT : undefined,
      hotelId: r.hotelId, state: r.state, rejectReason: r.rejectReason, needsDate: false, dateOptional: true,
    }));
  }
  const docs = type === 'BUS' ? (await partnerBusApi.documents(orgId)).data
    : type === 'TRAVEL_AGENCY' ? (await partnerTourApi.documents(orgId)).data : (await partnerCarApi.documents(orgId)).data;
  return wizardDocDefs(type, legalType).map(def => {
    const s = docStateOf(def.type, docs ?? []);
    return { key: def.type, type: def.type, label: def.label, hotelId: null, state: s.state, rejectReason: s.rejectReason, needsDate: def.needsDate, dateOptional: false };
  });
}

async function uploadRow(orgId: string, type: BusinessType, row: DocRow, up: TileUpload) {
  if (type === 'HOTEL') {
    await hotelDocumentsApi.upload(orgId, { file: up.file, type: row.type as HotelDocumentType, documentNumber: up.documentNumber, validUntil: up.validUntil, hotelId: row.hotelId });
  } else if (type === 'BUS') {
    // the wizard asks for a D1 document (label "Yetki belgesi (D1)"); B1 carriers upload theirs on the Belgeler page
    await partnerBusApi.uploadDocument(orgId, {
      file: up.file, type: row.type as BusDocType, documentNumber: up.documentNumber, validUntil: up.validUntil, busId: null,
      authorizationType: row.type === 'TRANSPORT_AUTHORIZATION' ? 'D1' : null,
    });
  } else if (type === 'TRAVEL_AGENCY') {
    await partnerTourApi.uploadDocument(orgId, { file: up.file, type: row.type as AgencyDocType, documentNumber: up.documentNumber, validUntil: up.validUntil });
  } else {
    await partnerCarApi.uploadDocument(orgId, { file: up.file, type: row.type as OrgDocumentType, documentNumber: up.documentNumber, validUntil: up.validUntil, vehicleId: null });
  }
}

function companyFrom(m: Membership): CompanyForm {
  return {
    name: m.organizationName, legalType: m.organizationLegalType, contactName: m.contactName ?? '',
    contactTitle: m.contactTitle ?? '', contactPhone: m.contactPhone ?? '',
  };
}

// ── Pieces ─────────────────────────────────────────────────────────────────────

function StepRail({ type, current, doneUpTo }: { type: BusinessType | null; current: WizardStep; doneUpTo: number }) {
  const steps = stepsFor(type);
  const index = steps.indexOf(current);
  return (
    <>
      <ol className="hidden space-y-1 lg:block" aria-label="Başvuru adımları">
        {steps.map((s, i) => {
          const done = i < doneUpTo && i !== index;
          return (
            <li key={s} aria-current={i === index ? 'step' : undefined}
              className={cn('flex items-start gap-3 rounded-xl px-3 py-2.5', i === index && 'bg-surface-container')}>
              <span className={cn('mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border text-sm font-semibold',
                done ? 'border-success bg-success text-on-success' : i === index ? 'border-primary bg-primary text-on-primary' : 'border-outline text-on-surface-variant')}>
                {done ? <span className="material-symbols-outlined text-[18px]" aria-hidden="true">check</span> : <span className="num">{i + 1}</span>}
              </span>
              <span>
                <span className={cn('block text-sm', i === index ? 'font-bold text-on-surface' : 'font-semibold text-on-surface')}>{STEP_LABEL[s]}</span>
                <span className="block text-xs text-on-surface-variant">{STEP_HINT[s]}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <div className="lg:hidden">
        <p className="text-sm font-semibold text-on-surface">
          <span className="num">{stepCounterText(type, current)}</span>, {STEP_LABEL[current]}
        </p>
        <div className="mt-2 flex gap-1" aria-hidden="true">
          {steps.map((s, i) => <i key={s} className={cn('h-1 flex-1 rounded-full', i <= index ? 'bg-primary' : 'bg-outline-variant')} />)}
        </div>
      </div>
    </>
  );
}

function StepFooter({ onBack, onNext, nextLabel, nextDisabled, busy, backLabel = 'Geri' }: {
  onBack?: () => void; onNext: () => void; nextLabel: string; nextDisabled?: boolean; busy?: boolean; backLabel?: string;
}) {
  return (
    <div className="mt-6 flex flex-wrap items-center gap-3">
      {onBack && <Button type="button" variant="ghost" onClick={onBack} disabled={busy}>{backLabel}</Button>}
      <Button type="button" onClick={onNext} disabled={nextDisabled || busy}>{busy ? 'Kaydediliyor' : nextLabel}</Button>
    </div>
  );
}

function SummaryRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-outline-variant py-3 sm:grid-cols-[180px_1fr]">
      <dt className="text-sm text-on-surface-variant">{label}</dt>
      <dd className="text-sm font-semibold text-on-surface">{children}</dd>
    </div>
  );
}

// ── Wizard ─────────────────────────────────────────────────────────────────────

export function Wizard() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [startNew, setStartNew] = useState(false);

  const [step, setStep] = useState<WizardStep>('type');
  const [furthest, setFurthest] = useState(0);
  const [type, setType] = useState<BusinessType | null>(null);
  const [org, setOrg] = useState<OrgRef | null>(null);
  const [company, setCompany] = useState<CompanyForm>(EMPTY_COMPANY);
  const [companyErrors, setCompanyErrors] = useState<CompanyErrors>({});
  const [hotels, setHotels] = useState<PartnerHotel[]>([]);
  const [facility, setFacility] = useState<FacilityForm>(EMPTY_FACILITY);
  const [facilityErrors, setFacilityErrors] = useState<FacilityErrors>({});
  const [rows, setRows] = useState<DocRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);
  const inFlight = useRef(false);

  const view = applicationView(memberships);

  const resumeDraft = useCallback(async (m: Membership) => {
    const t = m.organizationBusinessType;
    const legal = m.organizationLegalType;
    const hotelList = t === 'HOTEL' ? (await partnerApi.hotelsByOrganization(m.organizationId)).data ?? [] : [];
    const docRows = await loadDocRows(m.organizationId, t, legal);
    const target = resumeStep(m, { hotelCount: hotelList.length, documentStates: docRows.map(r => r.state) });
    setType(t);
    setOrg({ id: m.organizationId, legalType: legal });
    setCompany(companyFrom(m));
    setHotels(hotelList);
    setRows(docRows);
    setStep(target);
    setFurthest(stepsFor(t).indexOf(target));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(async () => {
      try {
        const res = await partnerApi.myMemberships();
        if (cancelled) return;
        const list = res.data ?? [];
        setMemberships(list);
        const v = applicationView(list);
        if (v.kind === 'draft') await resumeDraft(v.membership);
      } catch (e) {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : 'Başvuru bilgileri yüklenemedi.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [resumeDraft]);

  async function guarded(action: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setFormError(null);
    try {
      await action();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'İşlem tamamlanamadı. Tekrar deneyin.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function refreshRows(orgRef: OrgRef | null = org, t: BusinessType | null = type) {
    if (!orgRef || !t) return;
    setRows(await loadDocRows(orgRef.id, t, orgRef.legalType));
  }

  async function go(target: WizardStep) {
    if (target === 'documents' || target === 'summary') await refreshRows();
    setStep(target);
    setFurthest(f => Math.max(f, stepsFor(type).indexOf(target)));
  }

  function chooseType(t: BusinessType) {
    if (org) return;
    setType(t);
    if (t === 'BUS' || t === 'TRAVEL_AGENCY') setCompany(c => ({ ...c, legalType: 'COMPANY' }));
  }

  function saveCompany() {
    const errors = validateCompany(company, type);
    setCompanyErrors(errors);
    if (Object.keys(errors).length > 0 || !type) return;
    void guarded(async () => {
      const body = applicationBody(company);
      let current = org;
      if (!current) {
        const res = await partnerApi.createOrganization({ ...body, businessType: type });
        current = { id: res.data.id, legalType: body.legalType };
      } else {
        await organizationApplicationApi.update(current.id, body);
        current = { id: current.id, legalType: body.legalType };
      }
      setOrg(current);
      const target = nextStep(type, 'company');
      if (target === 'documents') await refreshRows(current, type);
      if (type === 'HOTEL') setHotels((await partnerApi.hotelsByOrganization(current.id)).data ?? []);
      setStep(target);
      setFurthest(f => Math.max(f, stepsFor(type).indexOf(target)));
    });
  }

  function addFacility() {
    const errors = validateFacility(facility);
    setFacilityErrors(errors);
    if (Object.keys(errors).length > 0 || !org) return;
    void guarded(async () => {
      const res = await partnerApi.createHotel({
        name: facility.name.trim(), city: facility.city.trim(), country: 'Türkiye', address: facility.address.trim(),
        starRating: facility.starRating, description: null, organizationId: org.id,
      });
      setHotels(h => [...h, res.data]);
      setFacility(EMPTY_FACILITY);
      toast.success('Tesis kaydedildi.');
    });
  }

  function upload(row: DocRow) {
    return async (up: TileUpload) => {
      if (!org || !type) return;
      await uploadRow(org.id, type, row, up);
      toast.success('Belge yüklendi.');
      await refreshRows();
    };
  }

  function submit() {
    if (!org) return;
    void guarded(async () => {
      const res = await organizationApplicationApi.submit(org.id);
      setSubmittedAt(res.data.submittedAt ?? new Date().toISOString());
    });
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  if (loading) return <div className="mx-auto max-w-3xl px-5 py-12"><LoadingRows /></div>;
  if (loadError) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-12">
        <Card className="p-6"><p className="text-sm text-error">{loadError}</p>
          <Button className="mt-4" onClick={() => window.location.reload()}>Tekrar dene</Button></Card>
      </div>
    );
  }

  if (submittedAt) {
    return (
      <div className="mx-auto max-w-2xl px-5 py-12">
        <span className="material-symbols-outlined text-5xl text-success" aria-hidden="true">task_alt</span>
        <h1 className="mt-3 font-display text-4xl text-on-surface">Başvurunuz alındı</h1>
        <p className="mt-3 text-on-surface-variant">
          Waylo ekibi işletmenizi ve belgelerinizi inceler. Sonuç size e-posta ile de bildirilir. Eksik veya reddedilen bir belge olursa sebebini işletme panelinde görürsünüz.
          İşletmeniz onaylanınca ilanlarınızı eklemeye başlayabilirsiniz.
        </p>
        <p className="mt-2 text-sm text-on-surface-variant">Gönderildi <span className="num">{formatSubmittedDate(submittedAt)}</span></p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/partner" className={PRIMARY_LINK}>İşletme paneline git</Link>
          <Link href={WRITE_TO_WAYLO_PATH} className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-primary underline" data-testid="write-to-waylo">{WRITE_TO_WAYLO_ACTION}</Link>
        </div>
      </div>
    );
  }

  if (!startNew && (view.kind === 'submitted' || view.kind === 'active')) {
    const m = view.membership;
    return (
      <div className="mx-auto max-w-2xl px-5 py-12">
        <h1 className="font-display text-4xl text-on-surface">{view.kind === 'submitted' ? 'Başvurunuz inceleniyor' : 'İşletmeniz onaylandı'}</h1>
        <p className="mt-3 text-on-surface-variant">
          {view.kind === 'submitted'
            ? `${m.organizationName} için başvurunuz ${formatSubmittedDate(m.submittedAt)} tarihinde gönderildi. Waylo ekibi işletmenizi ve belgelerinizi inceliyor. Sonuç e-posta ile de bildirilir.`
            : `${m.organizationName} onaylandı. İlanlarınızı işletme panelinden ekleyebilirsiniz.`}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/partner" className={PRIMARY_LINK}>İşletme paneline git</Link>
          {view.kind === 'submitted' && <Link href={WRITE_TO_WAYLO_PATH} className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-primary underline" data-testid="write-to-waylo">{WRITE_TO_WAYLO_ACTION}</Link>}
          <Button variant="ghost" onClick={() => setStartNew(true)}>Başka bir işletme için başvur</Button>
        </div>
      </div>
    );
  }

  const allUploaded = documentsUploaded(rows.map(r => r.state));
  const info = type ? BUSINESS_TYPE_INFO.find(i => i.type === type) : null;

  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-5 py-8 lg:grid-cols-[260px_1fr] lg:gap-12 lg:py-12">
      <aside><StepRail type={type} current={step} doneUpTo={furthest} /></aside>
      <main className="min-w-0">
        {step === 'type' && (
          <section>
            <PageHeader title="Waylo'da ne listelemek istiyorsunuz?" />
            <p className="mt-3 max-w-prose text-on-surface-variant">
              Seçiminiz, sonraki adımlarda istenen belgeleri belirler. Birden fazla türünüz varsa her biri için ayrı başvuru yaparsınız.
            </p>
            <div role="radiogroup" aria-label="İşletme türü" className="mt-6 space-y-3">
              {(['HOTEL', 'CAR_RENTAL', 'BUS', 'TRAVEL_AGENCY'] as BusinessType[]).map(t => (
                <button key={t} type="button" role="radio" aria-checked={type === t} disabled={!!org && type !== t} onClick={() => chooseType(t)}
                  className={cn('flex w-full items-center gap-4 rounded-xl border-2 p-4 text-left transition-colors active:scale-[0.99] disabled:opacity-50', focusRing,
                    type === t ? 'border-primary bg-primary-container/20' : 'border-outline-variant bg-surface-container-lowest hover:border-primary/60 hover:bg-surface-container-low active:bg-surface-container')}>
                  <span className="material-symbols-outlined flex size-12 shrink-0 items-center justify-center rounded-xl bg-surface-container text-2xl text-primary" aria-hidden="true">{TYPE_ICON[t]}</span>
                  <span className="flex-1">
                    <span className="block font-display text-2xl text-on-surface">{BUSINESS_TYPE_LABEL[t]}</span>
                    <span className="block text-sm text-on-surface-variant">{TYPE_BLURB[t]}</span>
                  </span>
                  <span className={cn('material-symbols-outlined text-2xl', type === t ? 'text-primary' : 'text-outline')} aria-hidden="true">
                    {type === t ? 'radio_button_checked' : 'radio_button_unchecked'}
                  </span>
                </button>
              ))}
            </div>
            {info && (
              <p className="mt-4 text-sm text-on-surface-variant">
                {info.title} için şu belgeler istenecek: {info.documents.join(', ')}.
              </p>
            )}
            <div className="mt-6 flex items-center gap-3">
              <Link href="/isletme" className={cn('inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-on-surface-variant transition-colors hover:bg-surface-container-low hover:text-on-surface active:bg-surface-container', focusRing)}>Vazgeç</Link>
              <Button type="button" disabled={!type} onClick={() => void go(nextStep(type, 'type'))}>Devam et</Button>
            </div>
          </section>
        )}

        {step === 'company' && type && (
          <section>
            <PageHeader title="Firma ve yetkili bilgileri" />
            <p className="mt-3 max-w-prose text-on-surface-variant">
              {BUSINESS_TYPE_LABEL[type]} başvurusu için firma unvanını ve başvuruyu yapan yetkili kişiyi yazın.
            </p>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field label="Firma unvanı" error={companyErrors.name}>
                  <input className={inputClass} value={company.name} maxLength={255} autoComplete="organization"
                    onChange={e => setCompany({ ...company, name: e.target.value })} />
                </Field>
              </div>
              {type !== 'BUS' && type !== 'TRAVEL_AGENCY' ? (
                <Field label="Hukuki şekil" error={companyErrors.legalType}>
                  <select className={inputClass} value={company.legalType}
                    onChange={e => setCompany({ ...company, legalType: e.target.value as CompanyForm['legalType'] })}>
                    <option value="COMPANY">{LEGAL_TYPE_LABEL.COMPANY}</option>
                    <option value="INDIVIDUAL">{LEGAL_TYPE_LABEL.INDIVIDUAL} (gerçek kişi)</option>
                  </select>
                </Field>
              ) : (
                <Field label="Hukuki şekil" hint={type === 'BUS' ? 'Otobüs firmaları şirket olarak başvurur.' : 'Seyahat acenteleri şirket olarak başvurur.'}>
                  <input className={inputClass} value={LEGAL_TYPE_LABEL.COMPANY} disabled readOnly />
                </Field>
              )}
              <div className="sm:col-span-2">
                <IndividualListingsNotice type={type} legalType={company.legalType} />
              </div>
              <Field label="Yetkili ad soyad" error={companyErrors.contactName}>
                <input className={inputClass} value={company.contactName} maxLength={120} autoComplete="name"
                  onChange={e => setCompany({ ...company, contactName: e.target.value })} />
              </Field>
              <Field label="Görevi" error={companyErrors.contactTitle}>
                <input className={inputClass} value={company.contactTitle} maxLength={80} autoComplete="organization-title"
                  onChange={e => setCompany({ ...company, contactTitle: e.target.value })} />
              </Field>
              <Field label="Telefon" error={companyErrors.contactPhone}>
                <input className={inputClass} type="tel" value={company.contactPhone} maxLength={20} autoComplete="tel" placeholder="+90 532 000 00 00"
                  onChange={e => setCompany({ ...company, contactPhone: e.target.value })} />
              </Field>
            </div>
            {formError && <p role="alert" className="mt-4 text-sm text-error">{formError}</p>}
            <StepFooter onBack={() => setStep(previousStep(type, 'company'))} onNext={saveCompany} nextLabel="Kaydet ve devam et" busy={busy} />
          </section>
        )}

        {step === 'facility' && type === 'HOTEL' && (
          <section>
            <PageHeader title="İlk tesisinizi ekleyin" />
            <p className="mt-3 max-w-prose text-on-surface-variant">
              Tesis önce taslak olarak kaydedilir. Oda tipi ve fiyatı onay beklerken de panelden girebilirsiniz. Siteye koymak için açıklama, en az 3 fotoğraf ve işletme onayı gerekir.
            </p>
            {hotels.length > 0 && (
              <ul className="mt-5 space-y-2">
                {hotels.map(h => (
                  <li key={h.id} className="flex items-center justify-between gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-3">
                    <span><span className="block text-sm font-semibold text-on-surface">{h.name}</span>
                      <span className="block text-xs text-on-surface-variant">{h.city}, {h.address}</span></span>
                    <StatusPill tone="success">Kaydedildi</StatusPill>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field label="Tesis adı" error={facilityErrors.name}>
                  <input className={inputClass} value={facility.name} onChange={e => setFacility({ ...facility, name: e.target.value })} />
                </Field>
              </div>
              <Field label="İl" error={facilityErrors.city}>
                <input className={inputClass} value={facility.city} onChange={e => setFacility({ ...facility, city: e.target.value })} />
              </Field>
              <Field label="Yıldız (isteğe bağlı)" error={facilityErrors.starRating}>
                <select className={inputClass} value={facility.starRating} onChange={e => setFacility({ ...facility, starRating: Number(e.target.value) })}>
                  {STAR_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </Field>
              <div className="sm:col-span-2">
                <Field label="Adres" error={facilityErrors.address}>
                  <input className={inputClass} value={facility.address} autoComplete="street-address" onChange={e => setFacility({ ...facility, address: e.target.value })} />
                </Field>
              </div>
            </div>
            {formError && <p role="alert" className="mt-4 text-sm text-error">{formError}</p>}
            <div className="mt-4">
              <Button type="button" variant="secondary" icon="add" onClick={addFacility} disabled={busy}>{hotels.length > 0 ? 'Bir tesis daha ekle' : 'Tesisi kaydet'}</Button>
            </div>
            <StepFooter onBack={() => setStep(previousStep(type, 'facility'))} onNext={() => void guarded(() => go('documents'))}
              nextLabel="Devam et" nextDisabled={hotels.length === 0} busy={busy} />
          </section>
        )}

        {step === 'documents' && type && (
          <section>
            <PageHeader title="Belgelerinizi yükleyin" />
            <p className="mt-3 max-w-prose text-on-surface-variant">
              Waylo ekibi her belgeyi ayrı inceler. Reddedilen olursa sebebini burada görürsünüz. Başvuruyu göndermeden önce her belgeyi yüklemeniz gerekir.
            </p>
            <p className="mt-3 text-sm font-semibold text-on-surface">
              <span className="num">{rows.filter(r => r.state === 'PENDING' || r.state === 'APPROVED').length} / {rows.length}</span> belge yüklendi
            </p>
            <ul className="mt-4 space-y-3">
              {rows.map(r => (
                <DocumentUploadTile key={r.key} docType={r.type} title={r.label} hint={r.hint} state={r.state} rejectReason={r.rejectReason}
                  needsDate={r.needsDate} dateOptional={r.dateOptional} onUpload={upload(r)} />
              ))}
            </ul>
            {!allUploaded && <p className="mt-4 text-sm text-on-surface-variant">Devam etmek için eksik belgeleri yükleyin.</p>}
            <StepFooter onBack={() => setStep(previousStep(type, 'documents'))} onNext={() => void guarded(() => go('summary'))}
              nextLabel="Özete geç" nextDisabled={!allUploaded} busy={busy} />
          </section>
        )}

        {step === 'summary' && type && (
          <section>
            <PageHeader title="Özet ve gönder" />
            <p className="mt-3 max-w-prose text-on-surface-variant">Bilgilerinizi kontrol edin. Gönderdikten sonra firma ve yetkili bilgilerini değiştiremezsiniz.</p>
            <dl className="mt-5 rounded-xl border border-outline-variant bg-surface-container-lowest px-4">
              <SummaryRow label="İşletme türü">{BUSINESS_TYPE_LABEL[type]}</SummaryRow>
              <SummaryRow label="Firma unvanı">{company.name}</SummaryRow>
              <SummaryRow label="Hukuki şekil">{LEGAL_TYPE_LABEL[company.legalType]}</SummaryRow>
              <SummaryRow label="Yetkili">{company.contactName}, {company.contactTitle}</SummaryRow>
              <SummaryRow label="Telefon"><span className="num">{company.contactPhone}</span></SummaryRow>
              {type === 'HOTEL' && <SummaryRow label="Tesisler">{hotels.map(h => h.name).join(', ') || '-'}</SummaryRow>}
              <SummaryRow label="Belgeler">
                <ul className="space-y-1">
                  {rows.map(r => (
                    <li key={r.key} className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-normal">{r.label}</span>
                      <StatusPill tone={REQUIREMENT_STATE_TONE[r.state]}>{REQUIREMENT_STATE_LABEL[r.state]}</StatusPill>
                    </li>
                  ))}
                </ul>
              </SummaryRow>
            </dl>
            <div className="mt-6 rounded-xl bg-surface-container p-4">
              <p className="text-sm font-semibold text-on-surface">Sonra ne olur?</p>
              <ol className="mt-2 space-y-1 text-sm text-on-surface-variant">
                {APPROVAL_SEQUENCE.slice(2).map(s => <li key={s.title}><span className="font-semibold text-on-surface">{s.title}.</span> {s.text}</li>)}
              </ol>
            </div>
            {formError && <p role="alert" className="mt-4 text-sm text-error">{formError}</p>}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Button type="button" variant="ghost" onClick={() => setStep(previousStep(type, 'summary'))} disabled={busy}>Geri</Button>
              <Button type="button" icon="send" onClick={submit} disabled={busy || !allUploaded}>{busy ? 'Gönderiliyor' : 'Başvuruyu gönder'}</Button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
