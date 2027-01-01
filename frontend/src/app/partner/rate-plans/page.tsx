'use client';

import { codeHint, normalizeCode } from '@/lib/code';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { usePartner } from '@/lib/partner-context';
import { catalogFormError, type CatalogField } from '@/lib/catalog-form-errors';
import { connectionErrorText } from '@/lib/api';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import {
  isVersionConflict,
  partnerApi,
  partnerErrorMessage,
  sectionErrorMessage,
  type RatePlan,
  type MealPlan,
  type CancellationPolicy,
  MEAL_PLAN_LABEL,
  CANCELLATION_POLICY_LABEL,
} from '@/lib/partner';
import { Button, DataTable, EmptyState, Field, LoadingRows, NeedsHotel, PageHeader, Section, StatusChip, inputClass } from '@/components/partner/ui';
import { firstProblem } from '@/lib/form-gate';

type FormState = {
  code: string;
  name: string;
  mealPlan: MealPlan;
  cancellationPolicy: CancellationPolicy;
  freeCancellationDaysBefore: number | null;
  description: string;
};

const EMPTY_FORM: FormState = {
  code: '',
  name: '',
  mealPlan: 'BREAKFAST',
  cancellationPolicy: 'FREE_CANCELLATION',
  freeCancellationDaysBefore: 3,
  description: '',
};

function RatePlanForm({
  hotelId,
  initial,
  onDone,
}: {
  hotelId: string;
  initial?: RatePlan;
  onDone: (saved: boolean) => void;
}) {
  const toast = useToast();
  const isEdit = !!initial;
  const [form, setForm] = useState<FormState>(
    initial
      ? { code: initial.code, name: initial.name, mealPlan: initial.mealPlan, cancellationPolicy: initial.cancellationPolicy, freeCancellationDaysBefore: initial.freeCancellationDaysBefore, description: initial.description ?? '' }
      : { ...EMPTY_FORM }
  );
  const [saving, setSaving] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [daysError, setDaysError] = useState<string | null>(null);
  const { error: formError, attempt, setError: setFormError } = useFormError();
  const [errField, setErrField] = useState<CatalogField | null>(null);
  const errorId = 'rate-plan-form-error';
  const fieldProps = (f: CatalogField, own?: string | null) => fieldErrorProps(errorId, own || (errField === f ? formError : null));
  const inFlight = useRef(false);

  const set =
    (k: keyof FormState) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      const v = k === 'code' ? e.target.value.toUpperCase() : e.target.value;
      setForm(f => ({ ...f, [k]: k === 'freeCancellationDaysBefore' && v !== '' ? parseInt(v, 10) : k === 'freeCancellationDaysBefore' && v === '' ? null : v }));
    };

  const validate = useCallback((): boolean => {
    let ok = true;
    let first: { field: CatalogField; text: string } | null = null;
    const codeRegex = /^[A-Z0-9_]{2,30}$/;
    // D137: an empty code is made from the name by the server; only a typed code is checked
    if (normalizeCode(form.code) && !codeRegex.test(normalizeCode(form.code))) {
      setCodeError('2-30 karakter, sadece A-Z 0-9 _');
      first = first ?? { field: 'code', text: 'Kod: A-Z, 0-9 ve _ kullanın (2-30 karakter).' };
      ok = false;
    } else {
      setCodeError(null);
    }
    if (!form.name.trim()) {
      setNameError('Ad gerekli');
      first = first ?? { field: 'name', text: 'Ad gerekli.' };
      ok = false;
    } else {
      setNameError(null);
    }
    if (form.cancellationPolicy === 'FREE_CANCELLATION') {
      const n = form.freeCancellationDaysBefore;
      if (n == null || isNaN(n) || n < 0 || n > 365 || !Number.isInteger(n)) {
        setDaysError('0-365 tam sayı gerekli');
        first = first ?? { field: 'freeCancellationDaysBefore', text: 'Ücretsiz iptal günü 0 ile 365 arasında tam sayı olmalı.' };
        ok = false;
      } else {
        setDaysError(null);
      }
    } else {
      setDaysError(null);
    }
    const f = first as { field: CatalogField; text: string } | null;
    setErrField(f ? f.field : null);
    setFormError(f ? f.text : null);
    return ok;
  }, [setFormError, form.code, form.name, form.cancellationPolicy, form.freeCancellationDaysBefore]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate() || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    try {
      if (isEdit && initial) {
        await partnerApi.updateRatePlan(hotelId, initial.id, {
          name: form.name.trim(),
          // PATCH ignores null; an empty string clears the description.
          description: form.description.trim(),
          mealPlan: form.mealPlan,
          cancellationPolicy: form.cancellationPolicy,
          freeCancellationDaysBefore: form.cancellationPolicy === 'NON_REFUNDABLE' ? null : form.freeCancellationDaysBefore,
          expectedVersion: initial.version,
        });
        toast.success('Fiyat seçeneği güncellendi');
      } else {
        const createBody = {
          ...(normalizeCode(form.code) ? { code: normalizeCode(form.code) } : {}),
          name: form.name.trim(),
          description: form.description.trim() || null,
          mealPlan: form.mealPlan,
          cancellationPolicy: form.cancellationPolicy,
          freeCancellationDaysBefore: form.cancellationPolicy === 'NON_REFUNDABLE' ? null : form.freeCancellationDaysBefore,
        };
        await partnerApi.createRatePlan(hotelId, createBody);
        toast.success('Fiyat seçeneği eklendi');
      }
      onDone(true);
    } catch (err) {
      // On a version conflict the form holds stale data: close it and show the fresh list (the toast says why).
      if (isEdit && isVersionConflict(err)) {
        toast.error(partnerErrorMessage(err, 'İşlem başarısız'));
        onDone(true);
      } else {
        // The error stays in the form: announced, the wrong field marked and focused (no toast that disappears).
        const problem = catalogFormError('rate', err, 'İşlem başarısız. Lütfen tekrar deneyin.');
        setErrField(problem.field);
        setFormError(connectionErrorText(err) ?? problem.text);
      }
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  const codeValid = !normalizeCode(form.code) || /^[A-Z0-9_]{2,30}$/.test(normalizeCode(form.code));

  return (
    <Section title={isEdit ? 'Fiyat seçeneğini düzenle' : 'Yeni fiyat seçeneği'}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label={isEdit ? 'Kod' : 'Kod (Gelişmiş, isteğe bağlı)'} error={codeError} hint={isEdit ? undefined : (codeHint(form.code) ?? 'Boş bırakırsanız Waylo addan yapar.')}>
          <input
            {...fieldProps('code', codeError)}
            className={inputClass}
            value={form.code}
            onChange={set('code')}
            autoFocus={false}
            placeholder="KAHVALTI_ESNEK"
            disabled={isEdit}
            maxLength={30}
            readOnly={isEdit}
          />
        </Field>
        <Field label="Ad" error={nameError}>
          <input {...fieldProps('name', nameError)} className={inputClass} value={form.name} onChange={set('name')} maxLength={120} />
        </Field>
        <Field label="Yemek düzeni">
          <select className={inputClass} value={form.mealPlan} onChange={set('mealPlan')}>
            {(Object.keys(MEAL_PLAN_LABEL) as MealPlan[]).map(k => (
              <option key={k} value={k}>{MEAL_PLAN_LABEL[k]}</option>
            ))}
          </select>
        </Field>
        <Field label="İptal koşulu">
          <select className={inputClass} value={form.cancellationPolicy} onChange={set('cancellationPolicy')}>
            {(Object.keys(CANCELLATION_POLICY_LABEL) as CancellationPolicy[]).map(k => (
              <option key={k} value={k}>{CANCELLATION_POLICY_LABEL[k]}</option>
            ))}
          </select>
        </Field>
        {form.cancellationPolicy === 'FREE_CANCELLATION' && (
          <Field label="Ücretsiz iptal gün öncesinde" error={daysError}>
            <input
              type="number"
              {...fieldProps('freeCancellationDaysBefore', daysError)}
              className={inputClass}
              value={form.freeCancellationDaysBefore ?? ''}
              onChange={set('freeCancellationDaysBefore')}
              min={0}
              max={365}
              step={1}
            />
          </Field>
        )}
        <div className="sm:col-span-2">
          <Field label="Açıklama" hint="İsteğe bağlı">
            <textarea {...fieldProps('description')} className={inputClass} rows={3} value={form.description} onChange={set('description')} />
          </Field>
        </div>
        <div className="sm:col-span-2 flex flex-wrap justify-end gap-2 border-t border-outline-variant pt-4">
          <FormError id={errorId} message={formError} attempt={attempt} className="mr-auto text-sm text-error" />
          <Button type="button" variant="ghost" onClick={() => onDone(false)}>Vazgeç</Button>
          <Button type="submit" icon="check" disabled={saving} blocked={firstProblem([[form.name.trim(), 'Fiyat seçeneğinin adını yazın.'], [codeValid, 'Kod 2 ile 30 karakter olmalı: büyük harf, rakam ya da alt çizgi.']])}>
            {saving ? 'Kaydediliyor' : isEdit ? 'Güncelle' : 'Oluştur'}
          </Button>
        </div>
      </form>
    </Section>
  );
}

export default function RatePlansPage() {
  const { membership, hotelId, loading: workspaceLoading } = usePartner();
  const [plans, setPlans] = useState<RatePlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ err: unknown } | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<RatePlan | null>(null);

  const load = useCallback(async (id: string) => {
    try {
      const res = await partnerApi.ratePlans(id, true);
      setPlans(res.data ?? []);
      setError(null);
    } catch (e) {
      setError({ err: e });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!hotelId) return;
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return load(hotelId); });
    return () => { cancelled = true; };
  }, [hotelId, load]);

  const toast = useToast();
  const toggling = useRef(false);

  const toggleStatus = async (plan: RatePlan) => {
    if (toggling.current || !hotelId) return;
    toggling.current = true;
    const newStatus = plan.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await partnerApi.updateRatePlan(hotelId, plan.id, {
        status: newStatus,
        expectedVersion: plan.version,
      });
      toast.success(newStatus === 'ACTIVE' ? 'Fiyat seçeneği aktif' : 'Fiyat seçeneği pasif');
    } catch (err) {
      toast.error(partnerErrorMessage(err, 'İşlem başarısız'));
    } finally {
      toggling.current = false;
      await load(hotelId);
    }
  };

  const cancellationText = (plan: RatePlan): string => {
    if (plan.cancellationPolicy === 'NON_REFUNDABLE') {
      return 'İade edilemez';
    }
    const x = plan.freeCancellationDaysBefore ?? 0;
    if (x === 0) {
      return 'Giriş gününe kadar ücretsiz iptal';
    }
    return `Girişten ${x} gün öncesine kadar ücretsiz iptal`;
  };

  if (workspaceLoading) return <LoadingRows />;
  if (!hotelId) return <NeedsHotel />;
  if (loading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={sectionErrorMessage(error.err, membership?.roles, 'Yüklenemedi')} />;

  return (
    <div className="space-y-space-lg">
      <PageHeader
        title="Fiyat seçenekleri"
        subtitle="Yemek düzeni ve iptal koşulları"
        actions={!showForm && !editing && (
          <Button icon="add" onClick={() => setShowForm(true)}>Yeni fiyat seçeneği</Button>
        )}
      />
      {showForm && (
        <RatePlanForm hotelId={hotelId} onDone={saved => { setShowForm(false); if (saved) void load(hotelId); }} />
      )}
      {editing && (
        <RatePlanForm key={editing.id} hotelId={hotelId} initial={editing}
          onDone={saved => { setEditing(null); if (saved) void load(hotelId); }} />
      )}
      {plans.length === 0 ? (
        !showForm && !editing && (
          <EmptyState
            icon="sell"
            title="Bu otelde fiyat seçeneği yok"
            description="Örnek: Kahvaltı dahil, ücretsiz iptal."
            action={<Button icon="add" onClick={() => setShowForm(true)}>Fiyat seçeneği ekle</Button>}
          />
        )
      ) : (
        <DataTable<RatePlan>
          caption="Fiyat seçenekleri"
          rows={plans}
          rowKey={plan => plan.id}
          columns={[
            {
              key: 'name', header: 'Fiyat seçeneği', primary: true,
              cell: plan => (
                <div className="min-w-0">
                  <p className="font-semibold text-on-surface">{plan.name}</p>
                  <p className="num text-xs font-normal text-on-surface-variant">{plan.code}</p>
                  {plan.description && <p className="mt-1 max-w-md text-xs font-normal text-on-surface-variant">{plan.description}</p>}
                </div>
              ),
            },
            { key: 'meal', header: 'Yemek düzeni', cell: plan => <StatusChip tone="neutral" icon="restaurant">{MEAL_PLAN_LABEL[plan.mealPlan]}</StatusChip> },
            { key: 'cancel', header: 'İptal koşulu', cell: plan => <span className="text-sm">{cancellationText(plan)}</span> },
            {
              key: 'status', header: 'Durum',
              cell: plan => <StatusChip tone={plan.status === 'ACTIVE' ? 'success' : 'neutral'}>{plan.status === 'ACTIVE' ? 'Aktif' : 'Pasif'}</StatusChip>,
            },
          ]}
          actions={plan => (
            <>
              <Button variant="secondary" onClick={() => { setShowForm(false); setEditing(plan); }}>Düzenle</Button>
              <Button variant="ghost" onClick={() => toggleStatus(plan)}>
                {plan.status === 'ACTIVE' ? 'Pasif yap' : 'Aktif yap'}
              </Button>
            </>
          )}
        />
      )}
    </div>
  );
}
