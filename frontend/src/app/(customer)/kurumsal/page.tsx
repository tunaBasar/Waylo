'use client';

import { useT } from '@/lib/i18n-context';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { saveFormDraft, takeFormDraft, formDraftKey } from '@/lib/form-draft';
import { loginUrl } from '@/lib/surface';
import { usePageShown } from '@/lib/use-page-shown';

import { Field, inputClass } from '@/components/partner/ui';
import { DateField } from '@/components/calendar/DateField';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import {
  EMPTY_GROUP_FORM, FLEX_LABEL, FLEXIBILITIES, GROUP_PAGE_INTRO, GROUP_PAGE_TITLE, GROUP_PAYMENT_NOTE, GROUP_GUEST_TEXT, GROUP_SIGN_IN_AND_SEND,
  NEED_LABEL, NEEDS, ORG_KIND_LABEL, ORG_KINDS, groupPaths, istanbulToday, validateGroupForm,
  type GroupErrors, type GroupField, type GroupForm, type GroupNeed, type GroupRequest,
} from '@/lib/group-request';

const GROUP_DRAFT_KEY = formDraftKey('group', 'kurumsal', '');

const chip = (on: boolean) =>
  `min-h-11 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${on
    ? 'border-primary bg-primary text-on-primary active:bg-primary/90'
    : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container active:bg-surface-container-high'}`;

/**
 * DECISIONS-3112-CONTRACT 7.2 "/kurumsal": what Waylo offers groups and the group request form. Signed-in customers only
 * (no guest pattern in crm-service): a guest reads the page and is asked to sign in before the form.
 */
export default function CorporatePage() {
  const { t } = useT();
  const { user } = useAuth();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState<GroupForm>({ ...EMPTY_GROUP_FORM });
  const [errors, setErrors] = useState<GroupErrors>({});
  const [busy, setBusy] = useState(false);
  const { error, attempt, setError } = useFormError();
  // Back from the sent request: an empty form, never the same request a second time.
  const sent = useRef(false);
  usePageShown(() => { if (sent.current) { sent.current = false; setForm({ ...EMPTY_GROUP_FORM }); setErrors({}); } });
  const today = istanbulToday();

  const set = <K extends GroupField>(k: K, v: GroupForm[K]) => setForm(f => ({ ...f, [k]: v }));
  const toggleNeed = (n: GroupNeed) => set('needs', form.needs.includes(n) ? form.needs.filter(x => x !== n) : [...form.needs, n]);
  const err = (k: GroupField) => fieldErrorProps(`gr-${k}-error`, errors[k]);

  // Back from the sign-in: the form the guest typed comes back once.
  const userId = user ? String(user.id) : null;
  useEffect(() => {
    const d = takeFormDraft<GroupForm>(GROUP_DRAFT_KEY, userId);
    if (d) setForm(d); // eslint-disable-line react-hooks/set-state-in-effect -- one restore after the sign-in
  }, [userId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const { body, errors: errs } = validateGroupForm(form, today);
    setErrors(errs);
    if (!body) { setError(t('Formdaki işaretli alanları düzeltin.')); return; }
    if (!user) { // a guest keeps the typed form through the sign-in (in memory only, see lib/form-draft)
      saveFormDraft(GROUP_DRAFT_KEY, form);
      router.push(loginUrl('/kurumsal'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = (await api.post<GroupRequest>(groupPaths.mine, body)).data;
      sent.current = true;
      router.push(`/kurumsal/talepler/${encodeURIComponent(created.id)}?gonderildi=1`);
    } catch (ex) {
      const field = ex instanceof ApiError ? (ex.body?.field as GroupField | undefined) : undefined;
      if (field) setErrors({ [field]: ex instanceof ApiError ? ex.message : '' });
      setError(ex instanceof ApiError ? t(ex.message) : t('Talep gönderilemedi. Bağlantınızı kontrol edip tekrar deneyin.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-space-md">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-on-surface">{t(GROUP_PAGE_TITLE)}</h1>
        <p className="max-w-[65ch] text-sm leading-relaxed text-on-surface-variant">{t(GROUP_PAGE_INTRO)}</p>
        <ul className="max-w-[65ch] list-disc space-y-1 pl-5 text-sm text-on-surface-variant">
          <li>{t('Kurumsal fatura: sepette ya da satın alırken Fatura bölümünden Kurumsal seçin.')}</li>
          <li>{t('Kalabalık gruplar: arama formlarının sınırını aşan gruplar için aşağıdaki formla teklif isteyin.')}</li>
          <li>{t(GROUP_PAYMENT_NOTE)}</li>
        </ul>
        {user && (
          <Link href="/kurumsal/talepler" data-testid="my-group-requests"
            className="inline-flex min-h-11 items-center rounded-xl px-1 text-sm font-semibold text-primary underline-offset-4 hover:underline">
            {t('Grup taleplerim')}
          </Link>
        )}
      </header>

      {!user && (
        <div className="rounded-xl bg-surface-container p-4 text-sm text-on-surface" data-testid="group-sign-in">
          <p>{t(GROUP_GUEST_TEXT)}</p>
          <Link href={`/login?next=${encodeURIComponent('/kurumsal')}`}
            className="mt-3 inline-flex min-h-11 items-center rounded-xl border border-outline px-4 text-sm font-semibold text-on-surface active:bg-surface-container-high">
            {t('Giriş yapın')}
          </Link>
        </div>
      )}
      {(
        <form ref={formRef} onSubmit={e => void submit(e)} noValidate className="space-y-space-md" data-testid="group-form">
          <fieldset className="space-y-3 rounded-xl border border-outline-variant/60 p-4">
            <legend className="px-1 text-base font-semibold text-on-surface">{t('Kurum')}</legend>
            <Field label={t('Kurum türü')} error={errors.organizationKind ? t(errors.organizationKind) : undefined}>
              <select value={form.organizationKind} onChange={e => set('organizationKind', e.target.value as GroupForm['organizationKind'])}
                className={inputClass} data-testid="gr-kind" {...err('organizationKind')}>
                <option value="">{t('Seçin')}</option>
                {ORG_KINDS.map(k => <option key={k} value={k}>{t(ORG_KIND_LABEL[k])}</option>)}
              </select>
            </Field>
            <Field label={t('Kurum adı')} error={errors.organizationName ? t(errors.organizationName) : undefined}>
              <input value={form.organizationName} onChange={e => set('organizationName', e.target.value)} maxLength={150}
                autoComplete="organization" className={inputClass} data-testid="gr-org" {...err('organizationName')} />
            </Field>
          </fieldset>

          <fieldset className="space-y-3 rounded-xl border border-outline-variant/60 p-4">
            <legend className="px-1 text-base font-semibold text-on-surface">{t('Ne gerekiyor?')}</legend>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('İhtiyaçlar')}>
              {NEEDS.map(n => (
                <button key={n} type="button" aria-pressed={form.needs.includes(n)} onClick={() => toggleNeed(n)}
                  className={chip(form.needs.includes(n))} data-testid={`gr-need-${n.toLowerCase()}`}
                  data-invalid={errors.needs ? 'true' : undefined}>{t(NEED_LABEL[n])}</button>
              ))}
            </div>
            {errors.needs && <p className="text-xs text-error" id="gr-needs-error">{errors.needs}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Nereden (isteğe bağlı)')} error={errors.origin ? t(errors.origin) : undefined}>
                <input value={form.origin} onChange={e => set('origin', e.target.value)} maxLength={100} className={inputClass} {...err('origin')} />
              </Field>
              <Field label={t('Nereye')} error={errors.destination ? t(errors.destination) : undefined}>
                <input value={form.destination} onChange={e => set('destination', e.target.value)} maxLength={100}
                  className={inputClass} data-testid="gr-destination" {...err('destination')} />
              </Field>
              <Field label={t('Gidiş')} error={errors.startDate ? t(errors.startDate) : undefined}>
                <DateField kind="travel" value={form.startDate} onChange={v => set('startDate', v)} min={today} ariaLabel={t('Gidiş')}
                  invalid={!!errors.startDate} errorId="gr-startDate-error" />
              </Field>
              <Field label={t('Dönüş')} error={errors.endDate ? t(errors.endDate) : undefined}>
                <DateField kind="travel" value={form.endDate} onChange={v => set('endDate', v)} min={form.startDate || today} ariaLabel={t('Dönüş')}
                  invalid={!!errors.endDate} errorId="gr-endDate-error" />
              </Field>
            </div>
            <Field label={t('Tarih esnekliği')}>
              <select value={form.flexibility} onChange={e => set('flexibility', e.target.value as GroupForm['flexibility'])} className={inputClass}>
                {FLEXIBILITIES.map(f => <option key={f} value={f}>{t(FLEX_LABEL[f])}</option>)}
              </select>
            </Field>
          </fieldset>

          <fieldset className="space-y-3 rounded-xl border border-outline-variant/60 p-4">
            <legend className="px-1 text-base font-semibold text-on-surface">{t('Kişiler')}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Yetişkin')} error={errors.adults ? t(errors.adults) : undefined}>
                <input value={form.adults} onChange={e => set('adults', e.target.value)} inputMode="numeric" className={inputClass}
                  data-testid="gr-adults" {...err('adults')} />
              </Field>
              <Field label={t('Çocukların yaşları')} hint={t('Örnek: 8, 12')} error={errors.childrenAges ? t(errors.childrenAges) : undefined}>
                <input value={form.childrenAges} onChange={e => set('childrenAges', e.target.value)} className={inputClass} {...err('childrenAges')} />
              </Field>
              <Field label={t('Tekerlekli sandalye kullanan kişi')} error={errors.wheelchairUsers ? t(errors.wheelchairUsers) : undefined}>
                <input value={form.wheelchairUsers} onChange={e => set('wheelchairUsers', e.target.value)} inputMode="numeric"
                  className={inputClass} {...err('wheelchairUsers')} />
              </Field>
              <Field label={t('Oda sayısı (isteğe bağlı)')} error={errors.rooms ? t(errors.rooms) : undefined}>
                <input value={form.rooms} onChange={e => set('rooms', e.target.value)} inputMode="numeric" className={inputClass} {...err('rooms')} />
              </Field>
            </div>
            <Field label={t('Diğer ihtiyaçlar')} hint={t('Erişilebilirlik, beslenme, ayrı odalar gibi')} error={errors.specialNeeds ? t(errors.specialNeeds) : undefined}>
              <textarea value={form.specialNeeds} onChange={e => set('specialNeeds', e.target.value)} maxLength={1000} rows={3}
                className={inputClass} {...err('specialNeeds')} />
            </Field>
          </fieldset>

          <fieldset className="space-y-3 rounded-xl border border-outline-variant/60 p-4">
            <legend className="px-1 text-base font-semibold text-on-surface">{t('Bütçe ve not')}</legend>
            <Field label={t('Bütçe (isteğe bağlı)')} hint={t('Örnek: kişi başı 5.000 TL')} error={errors.budget ? t(errors.budget) : undefined}>
              <input value={form.budget} onChange={e => set('budget', e.target.value)} maxLength={100} className={inputClass} {...err('budget')} />
            </Field>
            <Field label={t('Not (isteğe bağlı)')} error={errors.note ? t(errors.note) : undefined}>
              <textarea value={form.note} onChange={e => set('note', e.target.value)} maxLength={2000} rows={3} className={inputClass} {...err('note')} />
            </Field>
          </fieldset>

          <fieldset className="space-y-3 rounded-xl border border-outline-variant/60 p-4">
            <legend className="px-1 text-base font-semibold text-on-surface">{t('İletişim')}</legend>
            <Field label={t('Ad soyad')} error={errors.contactName ? t(errors.contactName) : undefined}>
              <input value={form.contactName} onChange={e => set('contactName', e.target.value)} autoComplete="name" maxLength={120}
                className={inputClass} data-testid="gr-contact-name" {...err('contactName')} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Telefon')} hint={t('Örnek: 5xx xxx xx xx')} error={errors.contactPhone ? t(errors.contactPhone) : undefined}>
                <input value={form.contactPhone} onChange={e => set('contactPhone', e.target.value)} inputMode="tel" autoComplete="tel"
                  className={inputClass} data-testid="gr-contact-phone" {...err('contactPhone')} />
              </Field>
              <Field label={t('E-posta')} error={errors.contactEmail ? t(errors.contactEmail) : undefined}>
                <input value={form.contactEmail} onChange={e => set('contactEmail', e.target.value)} type="email" autoComplete="email"
                  className={inputClass} data-testid="gr-contact-email" {...err('contactEmail')} />
              </Field>
            </div>
          </fieldset>

          <FormError message={error} attempt={attempt} scope={formRef} />
          <button type="submit" disabled={busy} data-testid="gr-submit"
            className="min-h-11 w-full rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary active:opacity-90 disabled:opacity-50 sm:w-auto">
            {busy ? t('Gönderiliyor...') : user ? t('Teklif iste') : t(GROUP_SIGN_IN_AND_SEND)}
          </button>
        </form>
      )}
    </div>
  );
}
