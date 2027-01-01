'use client';

// Partner page "Olanaklar" (DECISIONS-3112-CONTRACT 5.2): checklists by group for the hotel and each room type, plus
// the three accessibility numbers. Saved directly, independent of publishing (publishing does not require it).
import { HotelPetRuleForm } from '@/components/partner/PartnerPetRule';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { api, connectionErrorText } from '@/lib/api';
import { FormError, fieldErrorProps, focusFirstInvalid, useFormError } from '@/lib/form-errors';
import { usePartner } from '@/lib/partner-context';
import { partnerErrorMessage, sectionErrorMessage } from '@/lib/partner';
import {
  AMENITY_GROUPS, amenitiesOfGroup, amenityFormErrors, amenityFormOf, amenityRequest, toggleAmenity,
  type AmenityForm, type HotelAmenitiesData,
} from '@/lib/hotel-amenities';
import { Button, EmptyState, Field, LoadingRows, NeedsHotel, PageHeader, Section, inputClass } from '@/components/partner/ui';

const box = 'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm text-on-surface hover:bg-surface-container active:bg-surface-container-high';

function Checklist({ level, value, onToggle, idPrefix }: { level: 'HOTEL' | 'ROOM'; value: string[]; onToggle: (code: string) => void; idPrefix: string }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {AMENITY_GROUPS.filter(g => amenitiesOfGroup(g.key, level).length > 0).map(g => (
        <fieldset key={g.key} className="space-y-1">
          <legend className="mb-1 text-sm font-semibold text-on-surface">{g.label}</legend>
          {amenitiesOfGroup(g.key, level).map(a => (
            <label key={a.code} className={box}>
              <input type="checkbox" className="h-5 w-5 accent-primary" checked={value.includes(a.code)}
                onChange={() => onToggle(a.code)} data-testid={`${idPrefix}-${a.code}`} />
              {a.label}
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  );
}

export default function PartnerAmenitiesPage() {
  const { membership, hotelId, loading: workspaceLoading } = usePartner();
  const toast = useToast();
  const [data, setData] = useState<{ hotelId: string; d: HotelAmenitiesData } | null>(null);
  const [form, setForm] = useState<AmenityForm | null>(null);
  const [error, setError] = useState<{ err: unknown } | null>(null);
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const { error: formError, attempt, setError: setFormError } = useFormError();
  const formRef = useRef<HTMLFormElement>(null);
  const errorId = 'amenities-form-error';

  const load = useCallback(async (id: string) => {
    try {
      const res = await api.get<HotelAmenitiesData>(`/api/hotels/${encodeURIComponent(id)}/amenities?includeInactive=true`);
      if (!res.data) throw new Error('Yüklenemedi');
      setData({ hotelId: id, d: res.data });
      setForm(amenityFormOf(res.data));
      setError(null);
    } catch (e) {
      setError({ err: e });
    }
  }, []);

  useEffect(() => {
    if (!hotelId) return;
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return load(hotelId); });
    return () => { cancelled = true; };
  }, [hotelId, load]);

  if (workspaceLoading) return <LoadingRows />;
  if (!hotelId) return <div className="space-y-space-lg"><PageHeader title="Olanaklar" subtitle="Seçili otelin olanakları ve erişilebilirlik bilgisi" /><NeedsHotel /></div>;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={sectionErrorMessage(error.err, membership?.roles, 'Yüklenemedi')} />;
  if (!data || data.hotelId !== hotelId || !form) return <LoadingRows />;

  const errors = showErrors ? amenityFormErrors(form) : {};
  const number = (k: 'accessibleRooms' | 'narrowestDoorCm' | 'entranceSteps') => ({
    ...fieldErrorProps(errorId, errors[k]),
    className: inputClass, inputMode: 'numeric' as const, value: form[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value.replace(/\D/g, '') }),
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form || !hotelId || saving) return;
    const errs = amenityFormErrors(form);
    if (Object.keys(errs).length > 0) {
      setShowErrors(true);
      setFormError(Object.values(errs)[0] ?? null);
      requestAnimationFrame(() => focusFirstInvalid(formRef.current));
      return;
    }
    setShowErrors(false);
    setFormError(null);
    setSaving(true);
    try {
      const res = await api.put<HotelAmenitiesData>(`/api/hotels/${encodeURIComponent(hotelId)}/amenities`, amenityRequest(form));
      if (res.data) { setData({ hotelId, d: res.data }); setForm(amenityFormOf(res.data)); }
      toast.success('Olanaklar kaydedildi');
    } catch (err) {
      setFormError(connectionErrorText(err) ?? partnerErrorMessage(err, 'Kaydedilemedi. Lütfen tekrar deneyin.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-space-lg">
      <PageHeader title="Olanaklar" subtitle="Misafirler otelleri bu bilgilere göre filtreler. Yayın için zorunlu değildir." />
      <form ref={formRef} onSubmit={submit} className="space-y-space-lg" noValidate>
        <Section title="Otelin olanakları">
          <Checklist level="HOTEL" value={form.hotelCodes} idPrefix="hotel"
            onToggle={code => setForm({ ...form, hotelCodes: toggleAmenity(form.hotelCodes, code) })} />
        </Section>

        <Section title="Erişilebilirlik bilgileri">
          <p className="mb-3 text-sm text-on-surface-variant">Bilmediğiniz alanı boş bırakın. Misafir sayfasında yalnızca girdiğiniz bilgiler gösterilir.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Engelli odası sayısı" error={errors.accessibleRooms}><input {...number('accessibleRooms')} placeholder="Örnek: 2" /></Field>
            <Field label="En dar kapı genişliği (cm)" error={errors.narrowestDoorCm}><input {...number('narrowestDoorCm')} placeholder="Örnek: 80" /></Field>
            <Field label="Girişteki basamak sayısı" error={errors.entranceSteps}><input {...number('entranceSteps')} placeholder="Basamak yoksa 0" /></Field>
          </div>
        </Section>

        {data.d.roomTypes.length === 0 ? (
          <Section title="Oda olanakları">
            <p className="text-sm text-on-surface-variant">Oda olanaklarını girmek için önce Oda tipleri sayfasında oda tipi ekleyin.</p>
          </Section>
        ) : data.d.roomTypes.map(rt => (
          <Section key={rt.roomTypeId} id={`room-${rt.roomTypeId}`} title={`Oda olanakları: ${rt.name}`}>
            {/* Live run 5.2: the room's name is part of each checkbox's group, so "Engelli odası" says which room it is. */}
            <div role="group" aria-labelledby={`room-${rt.roomTypeId}-title`}>
            <Checklist level="ROOM" value={form.roomCodes[rt.roomTypeId] ?? []} idPrefix={`room-${rt.roomTypeId}`}
              onToggle={code => setForm({ ...form, roomCodes: { ...form.roomCodes, [rt.roomTypeId]: toggleAmenity(form.roomCodes[rt.roomTypeId] ?? [], code) } })} />
            </div>
          </Section>
        ))}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-outline-variant pt-4">
          <FormError id={errorId} message={formError} attempt={attempt} className="mr-auto text-sm text-error" />
          <Button type="submit" icon="check" disabled={saving}>{saving ? 'Kaydediliyor' : 'Kaydet'}</Button>
        </div>
      </form>
      <HotelPetRuleForm hotelId={hotelId} />
    </div>
  );
}
