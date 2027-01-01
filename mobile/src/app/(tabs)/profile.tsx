import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack, usePathname, useRouter, type Href } from 'expo-router';
import { useAuth } from '@/features/auth/AuthContext';
import { leaveForPlanner, logoutExit } from '@/features/auth/gate';
import { Button, ErrorBanner, Field, Screen } from '@/components/ui';
import { AppHeader, BandIconButton } from '@/components/AppHeader';
import { AccountHeaderCard, Collapsible } from '@/components/explore/AccountHub';
import { Hint, NavRow, Section, SuccessNote } from '@/features/account/AccountUi';
import { useLicence } from '@/features/licence/useLicence';
import { profileRowText } from '@/features/licence/rules';
import { profileApi, validateName, validatePasswordChange, PASSWORD_HINT } from '@/features/profile/api';
import { LoyaltySection } from '@/features/loyalty/LoyaltySection';
import { useT } from '@/i18n/LanguageContext';
import { errorText } from '@/i18n/error-text';

export default function ProfileScreen() {
  const { t, lang } = useT();
  const router = useRouter();
  const pathname = usePathname();
  const { user, logout, refreshProfile, applyAuth } = useAuth();
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [nameMsg, setNameMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [conf, setConf] = useState('');
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const licence = useLicence();
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (user) { setFirst(user.firstName); setLast(user.lastName); } }, [user]);

  async function saveName() {
    const err = validateName(first, last, t);
    if (err) { setNameMsg({ ok: false, text: err }); return; }
    setBusy(true); setNameMsg(null);
    try { await profileApi.update(first, last); await refreshProfile(); setNameMsg({ ok: true, text: t('Profil güncellendi.') }); }
    catch (e) { setNameMsg({ ok: false, text: errorText(e, t, lang, t('Güncellenemedi')) }); }
    finally { setBusy(false); }
  }
  async function savePassword() {
    const err = validatePasswordChange(cur, next, conf, user?.email, t);
    if (err) { setPwMsg({ ok: false, text: err }); return; }
    setBusy(true); setPwMsg(null);
    try {
      const d = await profileApi.changePassword(cur, next);
      if (d?.token && d.refreshToken) await applyAuth(d);
      setCur(''); setNext(''); setConf('');
      setPwMsg({ ok: true, text: t('Şifre güncellendi. Diğer oturumlar kapatıldı.') });
    } catch (e) { setPwMsg({ ok: false, text: errorText(e, t, lang, t('Şifre güncellenemedi')) }); }
    finally { setBusy(false); }
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title={t('Hesabım')} right={<BandIconButton icon="cog-outline" label={t('Ayarlar')} onPress={() => router.push('/settings')} />} />
      <Screen>
        {user ? (
          <AccountHeaderCard firstName={user.firstName} lastName={user.lastName} email={user.email} verified={!!user.emailVerified} />
        ) : null}
        <Section>
          <NavRow icon="card-account-details-outline" label={licence.loading || licence.error ? t('Ehliyetim') : t('Ehliyetim: {data}', { data: profileRowText(licence.data, t) })} onPress={() => router.push('/licence' as Href)} />
          <NavRow icon="account-group-outline" label={t('Yolcularım')} onPress={() => router.push('/travellers' as Href)} />
          <NavRow icon="heart-outline" label={t('Favorilerim')} onPress={() => router.push('/favourites' as Href)} />
          <NavRow icon="bell-ring-outline" label={t('Fiyat alarmlarım')} onPress={() => router.push('/price-alerts' as Href)} />
          <NavRow icon="star-outline" label={t('Yorum yazabileceğim konaklamalar')} onPress={() => router.push('/reviews')} />
          <NavRow icon="account-multiple-outline" label={t('Arkadaşlarım')} onPress={() => router.push('/friends' as Href)} />
          <NavRow icon="receipt-text-outline" label={t('Bölüşme davetleri')} onPress={() => router.push('/split-invitations' as Href)} />
          <NavRow icon="bell-outline" label={t('Bildirimler')} onPress={() => router.push('/notifications')} />
          <NavRow icon="lifebuoy" label={t('Destek taleplerim')} onPress={() => router.push('/support' as Href)} />
          <NavRow icon="office-building-outline" label={t('Şirket bilgilerim')} onPress={() => router.push('/sirket' as Href)} />
          <NavRow icon="domain" label={t('Kurumsal ve grup')} onPress={() => router.push('/kurumsal' as Href)} />
          <NavRow icon="help-circle-outline" label={t('Yardım ve sık sorulan sorular')} onPress={() => router.push('/yardim' as Href)} />
          <NavRow icon="file-document-outline" label={t('Yasal metinler')} onPress={() => router.push('/yasal' as Href)} />
          <NavRow icon="cog-outline" label={t('Ayarlar')} onPress={() => router.push('/settings')} last />
        </Section>
        <LoyaltySection />
        <Collapsible title={t('Kişisel bilgiler')} icon="account-edit-outline">
          <Field label={t('Ad')} value={first} onChangeText={setFirst} autoCapitalize="words" />
          <Field label={t('Soyad')} value={last} onChangeText={setLast} autoCapitalize="words" />
          {nameMsg && (nameMsg.ok ? <SuccessNote text={nameMsg.text} /> : <ErrorBanner message={nameMsg.text} />)}
          <Button title={t('Kaydet')} disabled={busy} onPress={saveName} />
        </Collapsible>
        <Collapsible title={t('Şifre değiştir')} icon="lock-reset">
          <Hint>{t(PASSWORD_HINT)}</Hint>
          <Field label={t('Mevcut şifre')} value={cur} onChangeText={setCur} secureTextEntry />
          <Field label={t('Yeni şifre')} value={next} onChangeText={setNext} secureTextEntry />
          <Field label={t('Yeni şifre (tekrar)')} value={conf} onChangeText={setConf} secureTextEntry />
          {pwMsg && (pwMsg.ok ? <SuccessNote text={pwMsg.text} /> : <ErrorBanner message={pwMsg.text} />)}
          <Button title={t('Şifreyi güncelle')} disabled={busy} onPress={savePassword} />
        </Collapsible>
        <Button kind="danger" title={t('Çıkış yap')} onPress={() => { void logout(logoutExit(pathname) === 'home' ? () => leaveForPlanner(router) : undefined); }} />
      </Screen>
    </View>
  );
}
