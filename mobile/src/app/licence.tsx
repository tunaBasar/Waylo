import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import * as ImagePicker from 'expo-image-picker';
import { Stack, useRouter } from 'expo-router';
import { ApiError } from '@/api';
import { AppHeader } from '@/components/AppHeader';
import { StatusPill } from '@/components/StatusPill';
import { Button, ErrorBanner, Field, Screen } from '@/components/ui';
import { DateField } from '@/components/DateField';
import { Hint, Section, SuccessNote } from '@/features/account/AccountUi';
import { addDays, isoDate } from '@/features/dates';
import { licenceApi, type PickedPhoto } from '@/features/licence/api';
import {
  LICENCE_CLASSES, LICENCE_KVKK_NOTE, photoType, statusLabel, statusTone, validateLicenceForm, validatePhotos,
} from '@/features/licence/rules';
import { useLicence } from '@/features/licence/useLicence';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

function fmt(iso: string) { const [y, m, d] = iso.split('-'); return d && m && y ? `${d}.${m}.${y}` : iso; }

export default function LicenceScreen() {
  const router = useRouter();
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function pick(side: 'front' | 'back', source: 'camera' | 'library') {
    setError(null);
    try {
      const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) { setError(source === 'camera' ? 'Kamera izni verilmedi.' : 'Fotoğraf izni verilmedi.'); return; }
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, allowsMultipleSelection: false };
      const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (res.canceled || res.assets.length === 0) return;
      const a = res.assets[0];
      const type = photoType(a.mimeType, a.fileName ?? a.uri);
      if (!type) { setError('Yalnızca JPEG veya PNG fotoğraf yükleyebilirsiniz.'); return; }
      const photo: PickedPhoto = { uri: a.uri, type, name: `${side}.${type === 'image/png' ? 'png' : 'jpg'}` };
      if (side === 'front') setFront(photo); else setBack(photo);
    } catch { setError('Fotoğraf seçilemedi. Tekrar deneyin.'); }
  }

  async function submit() {
    setOk(null);
    const f = { fullName, licenceClass: cls, birthDate: birth ? isoDate(birth) : '', issueDate: issue ? isoDate(issue) : '', expiryDate: expiry ? isoDate(expiry) : '' };
    const err = validateLicenceForm(f) ?? validatePhotos(front, back);
    if (err) { setError(err); return; }
    if (!front || !back) return;
    setBusy(true); setError(null);
    try {
      await licenceApi.upload(f, front, back);
      setFront(null); setBack(null);
      setOk('Ehliyetiniz yüklendi ve incelemeye alındı.');
      lic.reload();
    } catch (e) { setError(e instanceof ApiError || e instanceof Error ? e.message : 'Ehliyet yüklenemedi'); }
    finally { setBusy(false); }
  }

  async function remove() {
    setBusy(true); setError(null); setOk(null);
    try { await licenceApi.remove(); setOk('Ehliyet bilgileriniz silindi.'); lic.reload(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Silinemedi'); }
    finally { setBusy(false); }
  }

  const today = new Date();
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title="Ehliyetim" onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} />
      <Screen>
        {lic.error && !lic.loading ? <ErrorBanner message={lic.error} /> : null}
        {licence ? (
          <Section title="Durum">
            <StatusPill tone={statusTone(licence.status)} text={statusLabel(licence.status)} />
            <Text style={s.meta}>{`${licence.fullName} · ${licence.licenceClass} sınıfı`}</Text>
            <Text style={s.meta}>{`Geçerlilik: ${fmt(licence.expiryDate)}`}</Text>
            {licence.status === 'REJECTED' && licence.rejectReason ? <Text style={s.reason}>{`Ehliyetiniz onaylanmadı: ${licence.rejectReason}`}</Text> : null}
            {licence.status === 'PENDING' ? <Hint>Ehliyetiniz inceleniyor. Onaydan sonra araç kiralayabilirsiniz.</Hint> : null}
          </Section>
        ) : null}
        <Section title={licence ? 'Yeniden yükle' : 'Ehliyet bilgileri'}>
          <Field label="Ad soyad (ehliyetteki gibi)" value={fullName} onChangeText={setFullName} autoCapitalize="words" />
          <Text style={s.label}>Sınıf</Text>
          <View style={s.chips}>
            {LICENCE_CLASSES.map((c) => (
              <Pressable key={c} accessibilityRole="button" accessibilityLabel={`${c} sınıfı`} accessibilityState={{ selected: cls === c }} onPress={() => setCls(c)} style={[s.chip, cls === c && s.chipOn]}>
                <Text style={[s.chipText, cls === c && s.chipTextOn]}>{c}</Text>
              </Pressable>
            ))}
          </View>
          <OptionalDate label="Doğum tarihi" value={birth} start={addDays(today, -365 * 30)} onChange={setBirth} />
          <OptionalDate label="Veriliş tarihi" value={issue} start={today} onChange={setIssue} />
          <OptionalDate label="Geçerlilik tarihi" value={expiry} start={addDays(today, 365 * 5)} onChange={setExpiry} />
          <PhotoPick label="Ön yüz" photo={front} onPick={(src) => pick('front', src)} />
          <PhotoPick label="Arka yüz" photo={back} onPick={(src) => pick('back', src)} />
          <Hint>{LICENCE_KVKK_NOTE}</Hint>
          <ErrorBanner message={error} />
          {ok ? <SuccessNote text={ok} /> : null}
          <Button title={licence ? 'Yeniden yükle' : 'Ehliyeti yükle'} disabled={busy} onPress={submit} />
        </Section>
        {licence ? (
          <Section title="Verilerim">
            <Hint>Ehliyet bilgilerinizi ve fotoğraflarınızı sildiğinizde yeni bir araç kiralamak için yeniden yüklemeniz gerekir.</Hint>
            <Button kind="danger" title="Ehliyet bilgilerimi sil" disabled={busy} onPress={remove} />
          </Section>
        ) : null}
      </Screen>
    </View>
  );
}

/** A date that starts empty: the first press shows the picker at a sensible start value. */
function OptionalDate({ label, value, start, onChange }: { label: string; value: Date | null; start: Date; onChange: (d: Date) => void }) {
  const s = useStyles(makeStyles);
  if (value) return <DateField label={label} value={value} onChange={onChange} />;
  return (
    <View style={{ gap: space.xs }}>
      <Text style={s.label}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label} seç`} onPress={() => onChange(start)} style={s.pick}>
        <Text style={s.pickText}>Tarih seçin</Text>
      </Pressable>
    </View>
  );
}

function PhotoPick({ label, photo, onPick }: { label: string; photo: PickedPhoto | null; onPick: (src: 'camera' | 'library') => void }) {
  const s = useStyles(makeStyles);
  const { color } = useTheme();
  return (
    <View style={{ gap: space.xs }}>
      <Text style={s.label}>{`${label} fotoğrafı`}</Text>
      {photo ? <Image source={{ uri: photo.uri }} accessibilityLabel={`${label} fotoğrafı önizleme`} style={[s.preview, { borderColor: color.outlineVariant }]} resizeMode="cover" /> : null}
      <View style={s.chips}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${label} kamera ile çek`} onPress={() => onPick('camera')} style={s.chip}><Text style={s.chipText}>Kamera</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`${label} galeriden seç`} onPress={() => onPick('library')} style={s.chip}><Text style={s.chipText}>Galeri</Text></Pressable>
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
  pick: { minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest },
  pickText: { ...type.bodyLg, color: color.onSurfaceVariant },
  preview: { width: '100%', aspectRatio: 1.6, borderRadius: radius.md, borderWidth: 1 },
});
