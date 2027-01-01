import { useT } from '@/i18n/LanguageContext';
import { useEffect, useRef, useState } from 'react';
import { usePageShown } from '@/features/usePageShown';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Pressable } from '@/components/Tap';
import { api, ApiError } from '@/api';
import { AsyncView, Button, ErrorBanner, Field, FieldError, Muted } from '@/components/ui';
import { DateField } from '@/components/DateField';
import { StatusPill } from '@/components/StatusPill';
import { Icon, NavRow, Section, StackScreen } from '@/features/account/AccountUi';
import { useAuth } from '@/features/auth/AuthContext';
import { useAsync } from '@/features/useAsync';
import { MIN_TOUCH, space, type Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import {
  EMPTY_GROUP_FORM, FLEX_LABEL, FLEXIBILITIES, GROUP_PAGE_INTRO, GROUP_PAYMENT_NOTE, GROUP_GUEST_TEXT, GROUP_SIGN_IN_AND_SEND, NEED_LABEL, NEEDS,
  ORG_KIND_LABEL, ORG_KINDS, PASSENGER_DATA_WHO, STATUS_LABEL, shownStatus, formatDay, groupPaths, istanbulToday, validateGroupForm,
  type GroupField, type GroupForm, type GroupRequest,
} from '@/features/group/groupRequest';
import {
  AGE_GROUP_LABEL, EMPTY_AGE_GROUPS, EMPTY_INSTITUTION, validateAgeGroups, validateInstitution, type AgeGroupsDraft, type InstitutionDraft,
} from '@/features/group/group-offer';
import { INVOICE_TAX_NUMBER_HINT, isValidInvoiceTaxNumber } from '@/features/orders/invoice';
import { setReturnTo } from '@/features/auth/gate';
import { formDraftKey, saveFormDraft, takeFormDraft } from '@/features/formDraft';

const GROUP_DRAFT_KEY = formDraftKey('group', 'kurumsal', '');
const AGE_FIELDS: (keyof AgeGroupsDraft)[] = ['infants', 'kids3to6', 'kids7to12', 'kids13to17', 'seniors'];
const ROOM_FIELDS: (keyof AgeGroupsDraft)[] = ['girls', 'boys', 'leaders'];

const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dateOf = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const TONE = { NEW: 'warning', IN_REVIEW: 'neutral', OFFERED: 'warning', ACCEPTED: 'success', DECLINED: 'neutral', EXPIRED: 'neutral', CLOSED: 'neutral' } as const;

/** DECISIONS-3112-CONTRACT 7.2 app screen under Hesap: the group request form and the customer's requests. */
export default function CorporateScreen() {
  const { t, lang } = useT();
  const { user } = useAuth();
  const router = useRouter();
  const s = useStyles(makeStyles);
  const { color, type } = useTheme();
  const today = istanbulToday();
  const mine = useAsync(() => api.get<GroupRequest[]>(groupPaths.mine), [], !!user);
  const [form, setForm] = useState<GroupForm>({ ...EMPTY_GROUP_FORM, startDate: today, endDate: today });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [groupsDraft, setGroupsDraft] = useState<AgeGroupsDraft>({ ...EMPTY_AGE_GROUPS });
  const [instDraft, setInstDraft] = useState<InstitutionDraft>({ ...EMPTY_INSTITUTION });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // Back from the sent request: an empty form, never the same request a second time.
  const sent = useRef(false);
  usePageShown(() => { if (sent.current) { sent.current = false; setForm({ ...EMPTY_GROUP_FORM, startDate: today, endDate: today }); setGroupsDraft({ ...EMPTY_AGE_GROUPS }); setInstDraft({ ...EMPTY_INSTITUTION }); setErrors({}); } });

  // Back from the sign-in: the form the guest typed comes back once.
  const userId = user ? String(user.id) : null;
  useEffect(() => {
    const d = takeFormDraft<GroupForm & { groupsDraft?: AgeGroupsDraft; instDraft?: InstitutionDraft }>(GROUP_DRAFT_KEY, userId);
    if (d) {
      const { groupsDraft: g, instDraft: i, ...f } = d;
      setForm(f); // eslint-disable-line react-hooks/set-state-in-effect -- one restore after the sign-in
      if (g) setGroupsDraft(g);
      if (i) setInstDraft(i);
    }
  }, [userId]);

  const set = <K extends GroupField>(k: K, v: GroupForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const errText = (k: string) => (errors[k] ? t(errors[k] as string) : null);

  async function submit() {
    const adultsNum = /^\d+$/.test(form.adults.trim()) ? Number(form.adults.trim()) : null;
    const groups = validateAgeGroups(groupsDraft, adultsNum);
    const inst = validateInstitution(instDraft, isValidInvoiceTaxNumber);
    const { body: base, errors: errs } = validateGroupForm(form, today, groups.children + groups.seniors);
    const extraErrors = { ...inst.errors, ...groups.errors };
    setErrors({ ...errs, ...extraErrors });
    const body = base && Object.keys(extraErrors).length === 0 ? { ...base, institution: inst.body, ageGroups: groups.body } : null;
    if (!body) { setMsg(t('Formdaki işaretli alanları düzeltin.')); return; }
    if (!user) { // a guest keeps the typed form through the sign-in (in memory only, see features/formDraft)
      saveFormDraft(GROUP_DRAFT_KEY, { ...form, groupsDraft, instDraft });
      setReturnTo('/kurumsal');
      router.navigate('/(auth)/login');
      return;
    }
    setBusy(true); setMsg(null);
    try {
      const created = await api.post<GroupRequest>(groupPaths.mine, body);
      sent.current = true;
      router.push(`/kurumsal/${created.id}?sent=1` as Href);
    } catch (e) {
      const field = e instanceof ApiError ? (e.details?.field as string | undefined) : undefined;
      if (field && e instanceof ApiError) setErrors({ [field]: e.message });
      setMsg(e instanceof ApiError ? t(e.message) : t('Talep gönderilemedi. Bağlantınızı kontrol edip tekrar deneyin.'));
    } finally { setBusy(false); }
  }

  const choice = (on: boolean, label: string, onPress: () => void, role: 'radio' | 'checkbox', key: string) => (
    <Pressable key={key} accessibilityRole={role} accessibilityState={role === 'radio' ? { selected: on } : { checked: on }} onPress={onPress}
      style={({ pressed }) => [s.chip, on && { backgroundColor: color.primary, borderColor: color.primary }, pressed && { opacity: 0.8 }]}>
      <Text style={[type.labelLg, { color: on ? color.onPrimary : color.onSurface }]}>{label}</Text>
    </Pressable>
  );

  return (
    <StackScreen title={t('Kurumsal ve grup')} subtitle={t(GROUP_PAGE_INTRO)}>
      <Muted>{t(GROUP_PAYMENT_NOTE)}</Muted>
      <Muted>{t(PASSENGER_DATA_WHO)}</Muted>
      {!user ? (
        <Section>
          <Muted>{t(GROUP_GUEST_TEXT)}</Muted>
          <Button kind="secondary" title={t('Giriş yapın')} onPress={() => { setReturnTo('/kurumsal'); router.navigate('/(auth)/login'); }} />
        </Section>
      ) : null}
      {(
        <>
          {user ? <AsyncView state={mine} emptyText={t('Henüz grup talebiniz yok.')}>
            {(rows) => rows.length > 0 ? (
              <Section title={t('Grup taleplerim')}>
                {rows.map((r, i) => (
                  <View key={r.id} style={s.rowWrap}>
                    <NavRow icon="domain" label={`${r.organizationName}, ${r.destination}, ${formatDay(r.startDate, lang)}`}
                      onPress={() => router.push(`/kurumsal/${r.id}` as Href)} last={i === rows.length - 1} />
                    <StatusPill tone={TONE[shownStatus(r)]} text={t(STATUS_LABEL[shownStatus(r)])} />
                  </View>
                ))}
              </Section>
            ) : null}
          </AsyncView> : null}

          <Section title={t('Kurum')}>
            <View style={s.wrap} accessibilityRole="radiogroup">
              {ORG_KINDS.map((k) => choice(form.organizationKind === k, t(ORG_KIND_LABEL[k]), () => set('organizationKind', k), 'radio', k))}
            </View>
            <FieldError message={errors.organizationKind ? t(errors.organizationKind) : null} />
            <Field label={t('Kurum adı')} value={form.organizationName} onChangeText={(v) => set('organizationName', v)} autoCapitalize="words" maxLength={150} />
            <FieldError message={errors.organizationName ? t(errors.organizationName) : null} />
            <Muted>{t('Fatura ve teklif kurum adına olacaksa aşağıdaki bilgileri yazın, teklifte görünür (isteğe bağlı).')}</Muted>
            <Field label={t('Kurum unvanı')} value={instDraft.title} onChangeText={(v) => setInstDraft((d) => ({ ...d, title: v }))} maxLength={200} />
            <FieldError message={errText('institution.title')} />
            <Field label={t('Vergi dairesi')} value={instDraft.taxOffice} onChangeText={(v) => setInstDraft((d) => ({ ...d, taxOffice: v }))} maxLength={100} />
            <FieldError message={errText('institution.taxOffice')} />
            <Field label={t('Vergi numarası')} value={instDraft.taxNumber} onChangeText={(v) => setInstDraft((d) => ({ ...d, taxNumber: v }))} keyboardType="number-pad" maxLength={14} />
            <Muted>{t(INVOICE_TAX_NUMBER_HINT)}</Muted>
            <FieldError message={errText('institution.taxNumber')} />
            <Field label={t('Kurum telefonu')} value={instDraft.phone} onChangeText={(v) => setInstDraft((d) => ({ ...d, phone: v }))} keyboardType="phone-pad" />
            <FieldError message={errText('institution.phone')} />
          </Section>

          <Section title={t('Ne gerekiyor?')}>
            <View style={s.wrap}>
              {NEEDS.map((n) => choice(form.needs.includes(n), t(NEED_LABEL[n]),
                () => set('needs', form.needs.includes(n) ? form.needs.filter((x) => x !== n) : [...form.needs, n]), 'checkbox', n))}
            </View>
            <FieldError message={errors.needs ? t(errors.needs) : null} />
            <Field label={t('Nereden (isteğe bağlı)')} value={form.origin} onChangeText={(v) => set('origin', v)} autoCapitalize="words" maxLength={100} />
            <FieldError message={errors.origin ? t(errors.origin) : null} />
            <Field label={t('Nereye')} value={form.destination} onChangeText={(v) => set('destination', v)} autoCapitalize="words" maxLength={100} />
            <FieldError message={errors.destination ? t(errors.destination) : null} />
            <DateField label={t('Gidiş')} value={dateOf(form.startDate)} minimumDate={dateOf(today)} onChange={(d) => set('startDate', isoOf(d))} />
            <FieldError message={errors.startDate ? t(errors.startDate) : null} />
            <DateField label={t('Dönüş')} value={dateOf(form.endDate)} minimumDate={dateOf(form.startDate)} onChange={(d) => set('endDate', isoOf(d))} />
            <FieldError message={errors.endDate ? t(errors.endDate) : null} />
            <View style={s.wrap} accessibilityRole="radiogroup">
              {FLEXIBILITIES.map((f) => choice(form.flexibility === f, t(FLEX_LABEL[f]), () => set('flexibility', f), 'radio', f))}
            </View>
          </Section>

          <Section title={t('Kişiler')}>
            <Field label={t('Yetişkin (18-64 yaş)')} value={form.adults} onChangeText={(v) => set('adults', v)} keyboardType="number-pad" />
            <FieldError message={errors.adults ? t(errors.adults) : null} />
            {AGE_FIELDS.map((k) => (
              <View key={k}>
                <Field label={k === 'seniors' ? t(AGE_GROUP_LABEL[k]) : t('{label} çocuk', { label: t(AGE_GROUP_LABEL[k]) })} value={groupsDraft[k]}
                  onChangeText={(v) => setGroupsDraft((g) => ({ ...g, [k]: v }))} keyboardType="number-pad" />
                <FieldError message={errText(`ageGroups.${k}`)} />
              </View>
            ))}
            <Field label={t('Tekerlekli sandalye kullanan kişi')} value={form.wheelchairUsers} onChangeText={(v) => set('wheelchairUsers', v)} keyboardType="number-pad" />
            <FieldError message={errors.wheelchairUsers ? t(errors.wheelchairUsers) : null} />
            <Field label={t('Oda sayısı (isteğe bağlı)')} value={form.rooms} onChangeText={(v) => set('rooms', v)} keyboardType="number-pad" />
            <FieldError message={errors.rooms ? t(errors.rooms) : null} />
            <Muted>{t('Odaları planlamamız için (isteğe bağlı): kaç kız, kaç erkek, kaç öğretmen ya da grup lideri? Öğretmenler yetişkin sayısına dahildir.')}</Muted>
            {ROOM_FIELDS.map((k) => (
              <View key={k}>
                <Field label={t(AGE_GROUP_LABEL[k])} value={groupsDraft[k]} onChangeText={(v) => setGroupsDraft((g) => ({ ...g, [k]: v }))} keyboardType="number-pad" />
                <FieldError message={errText(`ageGroups.${k}`)} />
              </View>
            ))}
            <Field label={t('Diğer ihtiyaçlar')} value={form.specialNeeds} onChangeText={(v) => set('specialNeeds', v)} multiline autoCapitalize="sentences" maxLength={1000} />
            <FieldError message={errors.specialNeeds ? t(errors.specialNeeds) : null} />
          </Section>

          <Section title={t('Bütçe ve not')}>
            <Field label={t('Bütçe (isteğe bağlı)')} value={form.budget} onChangeText={(v) => set('budget', v)} maxLength={100} />
            <Field label={t('Not (isteğe bağlı)')} value={form.note} onChangeText={(v) => set('note', v)} multiline autoCapitalize="sentences" maxLength={2000} />
            <FieldError message={errors.note ? t(errors.note) : null} />
          </Section>

          <Section title={t('İletişim')}>
            <Field label={t('Ad soyad')} value={form.contactName} onChangeText={(v) => set('contactName', v)} autoCapitalize="words" autoComplete="name" />
            <FieldError message={errors.contactName ? t(errors.contactName) : null} />
            <Field label={t('Telefon')} value={form.contactPhone} onChangeText={(v) => set('contactPhone', v)} keyboardType="phone-pad" autoComplete="tel" />
            <FieldError message={errors.contactPhone ? t(errors.contactPhone) : null} />
            <Field label={t('E-posta')} value={form.contactEmail} onChangeText={(v) => set('contactEmail', v)} keyboardType="email-address" autoComplete="email" />
            <FieldError message={errors.contactEmail ? t(errors.contactEmail) : null} />
          </Section>

          <ErrorBanner message={msg} />
          <Button title={busy ? t('Gönderiliyor...') : user ? t('Teklif iste') : t(GROUP_SIGN_IN_AND_SEND)} disabled={busy} onPress={submit} />
          <View style={s.hint}><Icon name="information-outline" /><Muted>{t('Teklifiniz hazır olduğunda e-posta ile haber veririz.')}</Muted></View>
        </>
      )}
    </StackScreen>
  );
}

const makeStyles = ({ color, radius }: Theme) => StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: MIN_TOUCH, paddingHorizontal: space.md, justifyContent: 'center', borderRadius: radius.lg, borderWidth: 1, borderColor: color.outlineVariant },
  rowWrap: { gap: space.xs },
  hint: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
});
