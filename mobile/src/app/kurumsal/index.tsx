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
  ORG_KIND_LABEL, ORG_KINDS, STATUS_LABEL, shownStatus, formatDay, groupPaths, istanbulToday, validateGroupForm,
  type GroupErrors, type GroupField, type GroupForm, type GroupRequest,
} from '@/features/group/groupRequest';
import { setReturnTo } from '@/features/auth/gate';
import { formDraftKey, saveFormDraft, takeFormDraft } from '@/features/formDraft';

const GROUP_DRAFT_KEY = formDraftKey('group', 'kurumsal', '');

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
  const [errors, setErrors] = useState<GroupErrors>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // Back from the sent request: an empty form, never the same request a second time.
  const sent = useRef(false);
  usePageShown(() => { if (sent.current) { sent.current = false; setForm({ ...EMPTY_GROUP_FORM, startDate: today, endDate: today }); setErrors({}); } });

  // Back from the sign-in: the form the guest typed comes back once.
  const userId = user ? String(user.id) : null;
  useEffect(() => {
    const d = takeFormDraft<GroupForm>(GROUP_DRAFT_KEY, userId);
    if (d) setForm(d); // eslint-disable-line react-hooks/set-state-in-effect -- one restore after the sign-in
  }, [userId]);

  const set = <K extends GroupField>(k: K, v: GroupForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function submit() {
    const { body, errors: errs } = validateGroupForm(form, today);
    setErrors(errs);
    if (!body) { setMsg(t('Formdaki işaretli alanları düzeltin.')); return; }
    if (!user) { // a guest keeps the typed form through the sign-in (in memory only, see features/formDraft)
      saveFormDraft(GROUP_DRAFT_KEY, form);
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
      const field = e instanceof ApiError ? (e.details?.field as GroupField | undefined) : undefined;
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
            <Field label={t('Yetişkin')} value={form.adults} onChangeText={(v) => set('adults', v)} keyboardType="number-pad" />
            <FieldError message={errors.adults ? t(errors.adults) : null} />
            <Field label={t('Çocukların yaşları (ör. 8, 12)')} value={form.childrenAges} onChangeText={(v) => set('childrenAges', v)} keyboardType="numbers-and-punctuation" />
            <FieldError message={errors.childrenAges ? t(errors.childrenAges) : null} />
            <Field label={t('Tekerlekli sandalye kullanan kişi')} value={form.wheelchairUsers} onChangeText={(v) => set('wheelchairUsers', v)} keyboardType="number-pad" />
            <FieldError message={errors.wheelchairUsers ? t(errors.wheelchairUsers) : null} />
            <Field label={t('Oda sayısı (isteğe bağlı)')} value={form.rooms} onChangeText={(v) => set('rooms', v)} keyboardType="number-pad" />
            <FieldError message={errors.rooms ? t(errors.rooms) : null} />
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
