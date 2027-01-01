import { getActiveLocale, isTurkishLocale } from '@/i18n/activeLocale';
import { useState } from 'react';
import { BirthDateField } from '@/components/BirthDateField';
import { Image, Linking, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import * as ImagePicker from 'expo-image-picker';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { BACK_TO_CART_TEXT, cameFromCart } from '@/features/licence/wayOut';
import { ApiError } from '@/api';
import { AppHeader } from '@/components/AppHeader';
import { StatusPill } from '@/components/StatusPill';
import { Button, ErrorBanner, Field, Screen } from '@/components/ui';
import { OptionalDateField } from '@/components/OptionalDateField';
import { Hint, Section, SuccessNote } from '@/features/account/AccountUi';
import { addDays, isoDate } from '@/features/dates';
import { licenceApi, type PickedPhoto } from '@/features/licence/api';
import {
  LICENCE_KVKK_NOTE, photoType, statusLabel, statusTone, validateLicenceForm, validatePhotos,
} from '@/features/licence/rules';
import {
  countryName, deleteLicenceWarning, formatIstanbul, isForeignCountry, licenceClassesFor, licenceClassLabel, pendingOrderText,
  FOREIGN_LICENCE_NOTE, FOREIGN_LICENCE_SOURCE_LABEL, FOREIGN_LICENCE_SOURCE_URL, LICENCE_COUNTRIES, LICENCE_EXTRA_FILE_LABEL,
} from '@/features/licence/wait';
import { useLicence } from '@/features/licence/useLicence';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { LegalNotice } from '@/features/legal/LegalUi';
import { useT } from '@/i18n/LanguageContext';
/** i7-6: one date form per language: "10.02.2027" / "10/02/2027". */
const dateSep = (): string => (isTurkishLocale(getActiveLocale()) ? '.' : '/');

function fmt(iso: string) { const [y, m, d] = iso.split('-'); return d && m && y ? `${d}${dateSep()}${m}${dateSep()}${y}` : iso; }

export default function LicenceScreen() {
  const { t } = useT();
  const router = useRouter();
  const params = useLocalSearchParams<{ from?: string }>();
  const s = useStyles(makeStyles);
  const lic = useLicence();
  const licence = lic.data;
  const [fullName, setFullName] = useState('');
  const [cls, setCls] = useState<string>('B');
  const [birth, setBirth] = useState<Date | null>(null);
  const [issue, setIssue] = useState<Date | null>(null);
  const [expiry, setExpiry] = useState<Date | null>(null);
  const [front, setFront] = useState<PickedPhoto | null>(null);
  const [back, setBack] = useState<PickedPhoto | null>(null);
  const [extra, setExtra] = useState<PickedPhoto | null>(null);
  const [country, setCountry] = useState('TR');
  const [foreignMode, setForeignMode] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const foreign = foreignMode || isForeignCountry(country);
  // live run 31.12: a re-upload after a rejection starts from the stored data, only the photos are picked again
  const [prefilled, setPrefilled] = useState(false);
  if (licence && !prefilled) {
    const day = (iso: string) => { const d = new Date(`${iso}T12:00:00`); return Number.isNaN(d.getTime()) ? null : d; };
    setPrefilled(true);
    setFullName(licence.fullName); setCls(licence.licenceClass); setCountry(licence.country ?? 'TR');
    setForeignMode(isForeignCountry(licence.country ?? 'TR'));
    setBirth(day(licence.birthDate)); setIssue(day(licence.issueDate)); setExpiry(day(licence.expiryDate));
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function pick(side: 'front' | 'back' | 'extra', source: 'camera' | 'library') {
    setError(null);
    try {
      const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) { setError(source === 'camera' ? t('Kamera izni verilmedi.') : t('Fotoğraf izni verilmedi.')); return; }
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, allowsMultipleSelection: false };
      const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (res.canceled || res.assets.length === 0) return;
      const a = res.assets[0];
      const type = photoType(a.mimeType, a.fileName ?? a.uri);
      if (!type) { setError(t('Yalnızca JPEG veya PNG fotoğraf yükleyebilirsiniz.')); return; }
      const photo: PickedPhoto = { uri: a.uri, type, name: `${side}.${type === 'image/png' ? 'png' : 'jpg'}` };
      if (side === 'front') setFront(photo); else if (side === 'back') setBack(photo); else setExtra(photo);
    } catch { setError(t('Fotoğraf seçilemedi. Tekrar deneyin.')); }
  }

  async function submit() {
    setOk(null);
    const f = { fullName, licenceClass: cls, birthDate: birth ? isoDate(birth) : '', issueDate: issue ? isoDate(issue) : '', expiryDate: expiry ? isoDate(expiry) : '', country };
    const err = (foreignMode && !country ? t('Ehliyeti veren ülkeyi seçin.') : null) ?? validateLicenceForm(f, new Date(), t) ?? validatePhotos(front, back, t);
    if (err) { setError(err); return; }
    if (!front || !back) return;
    setBusy(true); setError(null);
    try {
      await licenceApi.upload(f, front, back, foreign ? extra : null);
      setFront(null); setBack(null); setExtra(null);
      setOk(t('Ehliyetiniz yüklendi ve incelemeye alındı.'));
      lic.reload();
    } catch (e) { setError(e instanceof ApiError || e instanceof Error ? e.message : t('Ehliyet yüklenemedi')); }
    finally { setBusy(false); }
  }

  async function remove() {
    // DECISIONS-3112 2.2: a rental waiting for this licence runs into its deadline; say so before deleting
    if (deleteLicenceWarning(licence, t) && !confirmDelete) { setConfirmDelete(true); return; }
    setConfirmDelete(false);
    setBusy(true); setError(null); setOk(null);
    try { await licenceApi.remove(); setOk(t('Ehliyet bilgileriniz silindi.')); lic.reload(); }
    catch (e) { setError(e instanceof Error ? e.message : t('Silinemedi')); }
    finally { setBusy(false); }
  }

  // opened from the cart's licence refusal: lead back to it
  const fromCart = cameFromCart(params.from);
  const today = new Date();
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title={t('Ehliyetim')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} />
      <Screen>
        {fromCart ? <Button kind="secondary" title={t(BACK_TO_CART_TEXT)} onPress={() => router.navigate('/cart' as Href)} /> : null}
        {lic.error && !lic.loading ? <ErrorBanner message={lic.error} /> : null}
        {licence ? (
          <Section title={t('Durum')}>
            <StatusPill tone={statusTone(licence.status)} text={statusLabel(licence.status, t)} />
            <Text style={s.meta}>{`${licence.fullName} · ${t('{cls} sınıfı', { cls: licenceClassLabel(licence.licenceClass, t) })} · ${countryName(licence.country, t)}`}</Text>
            <Text style={s.meta}>{t('Geçerlilik: {date}', { date: fmt(licence.expiryDate) })}</Text>
            {licence.status === 'REJECTED' && licence.rejectReason ? <Text style={s.reason}>{t('Ehliyetiniz onaylanmadı: {reason}', { reason: licence.rejectReason })}</Text> : null}
            {licence.status === 'PENDING' ? <Hint>{licence.nearestDeadline
              ? pendingOrderText(formatIstanbul(Date.parse(licence.nearestDeadline), t), t)
              : t('Ehliyetiniz inceleniyor. Alışına 24 saatten fazla kalan araçları şimdi kiralayabilirsiniz.')}</Hint> : null}
          </Section>
        ) : null}
        <Section title={licence ? t('Yeniden yükle') : t('Ehliyet bilgileri')}>
          <Field label={t('Ad soyad (ehliyetteki gibi)')} value={fullName} onChangeText={setFullName} autoCapitalize="words" />
          <Text style={s.label}>{t('Ehliyeti veren ülke')}</Text>
          <View style={s.chips}>
            {LICENCE_COUNTRIES.filter(c => foreign || c.code === 'TR').map((c) => (
              <Pressable key={c.code} accessibilityRole="button" accessibilityLabel={t(c.name)} accessibilityState={{ selected: country === c.code }}
                onPress={() => { setCountry(c.code); setForeignMode(c.code !== 'TR'); if (!licenceClassesFor(c.code).includes(cls)) setCls('B'); }} style={[s.chip, country === c.code && s.chipOn]}>
                <Text style={[s.chipText, country === c.code && s.chipTextOn]}>{t(c.name)}</Text>
              </Pressable>
            ))}
            {!foreign ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t('Başka ülke')} onPress={() => { setForeignMode(true); setCountry(''); }} style={s.chip}>
                <Text style={s.chipText}>{t('Başka ülke')}</Text>
              </Pressable>
            ) : null}
          </View>
          {foreign ? (
            <Hint>{t(FOREIGN_LICENCE_NOTE)}</Hint>
          ) : null}
          {foreign ? (
            <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(FOREIGN_LICENCE_SOURCE_URL)} style={s.link}>
              <Text style={s.linkText}>{t(FOREIGN_LICENCE_SOURCE_LABEL)}</Text>
            </Pressable>
          ) : null}
          <Text style={s.label}>{t('Sınıf')}</Text>
          <View style={s.chips}>
            {licenceClassesFor(foreign ? 'XX' : 'TR').map((c) => (
              <Pressable key={c} accessibilityRole="button" accessibilityLabel={t('{cls} sınıfı', { cls: licenceClassLabel(c, t) })} accessibilityState={{ selected: cls === c }} onPress={() => setCls(c)} style={[s.chip, cls === c && s.chipOn]}>
                <Text style={[s.chipText, cls === c && s.chipTextOn]}>{licenceClassLabel(c, t)}</Text>
              </Pressable>
            ))}
          </View>
          <BirthDateField label={t('Doğum tarihi')} value={birth ? isoDate(birth) : ''} onChange={(iso) => setBirth(/^\d{4}-/.test(iso) ? new Date(`${iso}T12:00:00`) : null)} />
          <OptionalDateField label={t('Veriliş tarihi')} value={issue} start={today} onChange={setIssue} />
          <OptionalDateField label={t('Geçerlilik tarihi')} value={expiry} start={addDays(today, 365 * 5)} onChange={setExpiry} />
          <PhotoPick label={t('Ön yüz')} photo={front} onPick={(src) => pick('front', src)} />
          <PhotoPick label={t('Arka yüz')} photo={back} onPick={(src) => pick('back', src)} />
          {foreign ? <PhotoPick label={t(LICENCE_EXTRA_FILE_LABEL)} photo={extra} onPick={(src) => pick('extra', src)} /> : null}
          <Hint>{t(LICENCE_KVKK_NOTE)}</Hint>
          <LegalNotice kind="licence" />
          <ErrorBanner message={error} />
          {ok ? <SuccessNote text={ok} /> : null}
          {!birth || !issue || !expiry ? <Hint>{t(LICENCE_DATES_HINT)}</Hint> : null}
          <Button title={licence ? t('Yeniden yükle') : t('Ehliyeti yükle')} disabled={busy || !birth || !issue || !expiry} onPress={submit} />
        </Section>
        {licence ? (
          <Section title={t('Verilerim')}>
            <Hint>{t('Ehliyet bilgilerinizi ve fotoğraflarınızı sildiğinizde yeni bir araç kiralamak için yeniden yüklemeniz gerekir.')}</Hint>
            {confirmDelete ? <ErrorBanner message={deleteLicenceWarning(licence, t)} /> : null}
            <Button kind="danger" title={confirmDelete ? t('Yine de sil') : t('Ehliyet bilgilerimi sil')} disabled={busy} onPress={remove} />
            {confirmDelete ? <Button kind="secondary" title={t('Vazgeç')} onPress={() => setConfirmDelete(false)} /> : null}
          </Section>
        ) : null}
      </Screen>
    </View>
  );
}

/** 8.5: sending waits until the person chose all three dates. */
export const LICENCE_DATES_HINT = 'Doğum, veriliş ve geçerlilik tarihlerini seçin.';

function PhotoPick({ label, photo, onPick }: { label: string; photo: PickedPhoto | null; onPick: (src: 'camera' | 'library') => void }) {
  const { t } = useT();
  const s = useStyles(makeStyles);
  const { color } = useTheme();
  return (
    <View style={{ gap: space.xs }}>
      <Text style={s.label}>{t('{label} fotoğrafı', { label })}</Text>
      {photo ? <Image source={{ uri: photo.uri }} accessibilityLabel={t('{label} fotoğrafı önizleme', { label })} style={[s.preview, { borderColor: color.outlineVariant }]} resizeMode="cover" /> : null}
      <View style={s.chips}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('{label} kamera ile çek', { label })} onPress={() => onPick('camera')} style={s.chip}><Text style={s.chipText}>{t('Kamera')}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('{label} galeriden seç', { label })} onPress={() => onPick('library')} style={s.chip}><Text style={s.chipText}>{t('Galeri')}</Text></Pressable>
      </View>
    </View>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  label: { ...type.labelSm, color: color.onSurfaceVariant },
  meta: { ...type.bodyMd, color: color.onSurfaceVariant },
  reason: { ...type.bodyMd, color: color.error },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, paddingHorizontal: space.md, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest },
  chipOn: { borderWidth: 2, borderColor: color.primary, backgroundColor: color.surfaceLow },
  chipText: { ...type.labelLg, color: color.onSurface },
  chipTextOn: { color: color.primary },
  preview: { width: '100%', aspectRatio: 1.6, borderRadius: radius.md, borderWidth: 1 },
  link: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  linkText: { ...type.labelLg, color: color.primary, textDecorationLine: 'underline' },
});
