'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Field, inputClass } from '@/components/partner/ui';
import { DateField } from '@/components/calendar/DateField';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import {
  EMPTY_GROUP_FORM, FLEX_LABEL, FLEXIBILITIES, GROUP_PAGE_INTRO, GROUP_PAGE_TITLE, GROUP_PAYMENT_NOTE, GROUP_SIGN_IN_TEXT,
  NEED_LABEL, NEEDS, ORG_KIND_LABEL, ORG_KINDS, groupPaths, istanbulToday, validateGroupForm,
  type GroupErrors, type GroupField, type GroupForm, type GroupNeed, type GroupRequest,
} from '@/lib/group-request';

const chip = (on: boolean) =>
  `min-h-11 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${on
    ? 'border-primary bg-primary text-on-primary active:bg-primary/90'
    : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container active:bg-surface-container-high'}`;

/**
 * DECISIONS-3112-CONTRACT 7.2 "/kurumsal": what Waylo offers groups and the group request form. Signed-in customers only
 * (no guest pattern in crm-service): a guest reads the page and is asked to sign in before the form.
 */
export default function CorporatePage() {
  const { user } = useAuth();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState<GroupForm>({ ...EMPTY_GROUP_FORM });
  const [errors, setErrors] = useState<GroupErrors>({});
  const [busy, setBusy] = useState(false);
  const { error, attempt, setError } = useFormError();
  const today = istanbulToday();

  const set = <K extends GroupField>(k: K, v: GroupForm[K]) => setForm(f => ({ ...f, [k]: v }));
  const toggleNeed = (n: GroupNeed) => set('needs', form.needs.includes(n) ? form.needs.filter(x => x !== n) : [...form.needs, n]);
  const err = (k: GroupField) => fieldErrorProps(`gr-${k}-error`, errors[k]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const { body, errors: errs } = validateGroupForm(form, today);
    setErrors(errs);
    if (!body) { setError('Formdaki işaretli alanları düzeltin.'); return; }
    setBusy(true);
    setError(null);
    try {
      const created = (await api.post<GroupRequest>(groupPaths.mine, body)).data;
      router.push(`/kurumsal/talepler/${encodeURIComponent(created.id)}?gonderildi=1`);
    } catch (ex) {
      const field = ex instanceof ApiError ? (ex.body?.field as GroupField | undefined) : undefined;
      if (field) setErrors({ [field]: ex instanceof ApiError ? ex.message : '' });
      setError(ex instanceof ApiError ? ex.message : 'Talep gönderilemedi. Bağlantınızı kontrol edip tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-space-md">
      <header className="space-y-2">
        <h2 className="text-2xl font-semibold tracking-tight text-on-surface">{GROUP_PAGE_TITLE}</h2>
        <p className="max-w-[65ch] text-sm leading-relaxed text-on-surface-variant">{GROUP_PAGE_INTRO}</p>
        <ul className="max-w-[65ch] list-disc space-y-1 pl-5 text-sm text-on-surface-variant">
          <li>Kurumsal fatura: sepette ya da satın alırken Fatura bölümünden Kurumsal seçin.</li>
          <li>Kalabalık gruplar: arama formlarının sınırını aşan gruplar için aşağıdaki formla teklif isteyin.</li>
          <li>{GROUP_PAYMENT_NOTE}</li>
        </ul>
        {user && (
          <Link href="/kurumsal/talepler" data-testid="my-group-requests"
            className="inline-flex min-h-11 items-center rounded-xl px-1 text-sm font-semibold text-primary underline-offset-4 hover:underline">
            Grup taleplerim
          </Link>
        )}
      </header>

      {!user ? (
        <div className="rounded-xl bg-surface-container p-4 text-sm text-on-surface" data-testid="group-sign-in">
          <p>{GROUP_SIGN_IN_TEXT}</p>
          <Link href={`/login?next=${encodeURIComponent('/kurumsal')}`}
            className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary active:opacity-90">
            Giriş yapın
          </Link>
        </div>
      ) : (
        <form ref={formRef} onSubmit={e => void submit(e)} noValidate className="space-y-space-md" data-testid="group-form">
          <fieldset className="space-y-3 rounded-xl border border-outline-variant/60 p-4">
            <legend className="px-1 text-base font-semibold text-on-surface">Kurum</legend>
            <Field label="Kurum türü" error={errors.organizationKind}>
              <select value={form.organizationKind} onChange={e => set('organizationKind', e.target.value as GroupForm['organizationKind'])}
                className={inputClass} data-testid="gr-kind" {...err('organizationKind')}>
                <option value="">Seçin</option>
                {ORG_KINDS.map(k => <option key={k} value={k}>{ORG_KIND_LABEL[k]}</option>)}
              </select>
            </Field>
            <Field label="Kurum adı" error={errors.organizationName}>
              <input value={form.organizationName} onChange={e => set('organizationName', e.target.value)} maxLength={150}
                autoComplete="organization" className={inputClass} data-testid="gr-org" {...err('organizationName')} />
            </Field>
          </fieldset>

          <fieldset className="space-y-3 rounded-xl border border-outline-variant/60 p-4">
            <legend className="px-1 text-base font-semibold text-on-surface">Ne gerekiyor?</legend>
            <div className="flex flex-wrap gap-2" role="group" aria-label="İhtiyaçlar">
              {NEEDS.map(n => (
                <button key={n} type="button" aria-pressed={form.needs.includes(n)} onClick={() => toggleNeed(n)}
                  className={chip(form.needs.includes(n))} data-testid={`gr-need-${n.toLowerCase()}`}
                  data-invalid={errors.needs ? 'true' : undefined}>{NEED_LABEL[n]}</button>
              ))}
            </div>
            {errors.needs && <p className="text-xs text-error" id="gr-needs-error">{errors.needs}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nereden (isteğe bağlı)" error={errors.origin}>
                <input value={form.origin} onChange={e => set('origin', e.target.value)} maxLength={100} className={inputClass} {...err('origin')} />
              </Field>
              <Field label="Nereye" error={errors.destination}>
                <input value={form.destination} onChange={e => set('destination', e.target.value)} maxLength={100}
                  className={inputClass} data-testid="gr-destination" {...err('destination')} />
              </Field>
              <Field label="Gidiş" error={errors.startDate}>
                <DateField kind="travel" value={form.startDate} onChange={v => set('startDate', v)} min={today} ariaLabel="Gidiş"
                  invalid={!!errors.startDate} errorId="gr-startDate-error" />
              </Field>
              <Field label="Dönüş" error={errors.endDate}>
                <DateField kind="travel" value={form.endDate} onChange={v => set('endDate', v)} min={form.startDate || today} ariaLabel="Dönüş"
                  invalid={!!errors.endDate} errorId="gr-endDate-error" />
              </Field>
            </div>
            <Field label="Tarih esnekliği">
              <select value={form.flexibility} onChange={e => set('flexibility', e.target.value as GroupForm['flexibility'])} className={inputClass}>
                {FLEXIBILITIES.map(f => <option key={f} value={f}>{FLEX_LABEL[f]}</option>)}
              </select>
            </Field>
          </fieldset>

          <fieldset className="space-y-3 rounded-xl border border-outline-variant/60 p-4">
            <legend className="px-1 text-base font-semibold text-on-surface">Kişiler</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Yetişkin" error={errors.adults}>
                <input value={form.adults} onChange={e => set('adults', e.target.value)} inputMode="numeric" className={inputClass}
                  data-testid="gr-adults" {...err('adults')} />
              </Field>
              <Field label="Çocukların yaşları" hint="Örnek: 8, 12" error={errors.childrenAges}>
                <input value={form.childrenAges} onChange={e => set('childrenAges', e.target.value)} className={inputClass} {...err('childrenAges')} />
              </Field>
              <Field label="Tekerlekli sandalye kullanan kişi" error={errors.wheelchairUsers}>
                <input value={form.wheelchairUsers} onChange={e => set('wheelchairUsers', e.target.value)} inputMode="numeric"
                  className={inputClass} {...err('wheelchairUsers')} />
              </Field>
              <Field label="Oda sayısı (isteğe bağlı)" error={errors.rooms}>
                <input value={form.rooms} onChange={e => set('rooms', e.target.value)} inputMode="numeric" className={inputClass} {...err('rooms')} />
              </Field>
            </div>
            <Field label="Diğer ihtiyaçlar" hint="Erişilebilirlik, beslenme, ayrı odalar gibi" error={errors.specialNeeds}>
              <textarea value={form.specialNeeds} onChange={e => set('specialNeeds', e.target.value)} maxLength={1000} rows={3}
                className={inputClass} {...err('specialNeeds')} />
            </Field>
          </fieldset>

          <fieldset className="space-y-3 rounded-xl border border-outline-variant/60 p-4">
            <legend className="px-1 text-base font-semibold text-on-surface">Bütçe ve not</legend>
            <Field label="Bütçe (isteğe bağlı)" hint="Örnek: kişi başı 5.000 TL" error={errors.budget}>
              <input value={form.budget} onChange={e => set('budget', e.target.value)} maxLength={100} className={inputClass} {...err('budget')} />
            </Field>
            <Field label="Not (isteğe bağlı)" error={errors.note}>
              <textarea value={form.note} onChange={e => set('note', e.target.value)} maxLength={2000} rows={3} className={inputClass} {...err('note')} />
            </Field>
          </fieldset>

          <fieldset className="space-y-3 rounded-xl border border-outline-variant/60 p-4">
            <legend className="px-1 text-base font-semibold text-on-surface">İletişim</legend>
            <Field label="Ad soyad" error={errors.contactName}>
              <input value={form.contactName} onChange={e => set('contactName', e.target.value)} autoComplete="name" maxLength={120}
                className={inputClass} data-testid="gr-contact-name" {...err('contactName')} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Telefon" hint="Örnek: 5xx xxx xx xx" error={errors.contactPhone}>
                <input value={form.contactPhone} onChange={e => set('contactPhone', e.target.value)} inputMode="tel" autoComplete="tel"
                  className={inputClass} data-testid="gr-contact-phone" {...err('contactPhone')} />
              </Field>
              <Field label="E-posta" error={errors.contactEmail}>
                <input value={form.contactEmail} onChange={e => set('contactEmail', e.target.value)} type="email" autoComplete="email"
                  className={inputClass} data-testid="gr-contact-email" {...err('contactEmail')} />
              </Field>
            </div>
          </fieldset>

          <FormError message={error} attempt={attempt} scope={formRef} />
          <button type="submit" disabled={busy} data-testid="gr-submit"
            className="min-h-11 w-full rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary active:opacity-90 disabled:opacity-50 sm:w-auto">
            {busy ? 'Gönderiliyor...' : 'Teklif iste'}
          </button>
        </form>
      )}
    </div>
  );
}
