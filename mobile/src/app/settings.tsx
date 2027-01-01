import { usePathname, useRouter, type Href } from 'expo-router';
import { ClosingOverview } from '@/features/account/ClosingOverview';
import { CLOSING_PATH, closingWarnings, PERSONAL_DATA_BEFORE_CLOSING, PERSONAL_DATA_PATH_APP, PERSONAL_DATA_TEXT, PERSONAL_DATA_TITLE, WARNINGS_READ_TEXT, WHAT_IS_DELETED_TEXT, WHAT_STAYS_TEXT, type OpenBusiness } from '@/features/account/closing';
import { supportApi } from '@/features/support/api';
import { OBJECTION_TOPIC } from '@/features/orders/car-return';
import { loyaltyApi } from '@/features/loyalty/api';
import { useEffect, useRef, useState } from 'react';
import { announceLegalMissing } from '@/features/legal/payGate';
import { emailChangeGap } from '@/features/auth/formGate';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { useAuth } from '@/features/auth/AuthContext';
import { leaveForPlanner, logoutExit } from '@/features/auth/gate';
import { api, ApiError } from '@/api';
import { isCompleteCode } from '@/features/auth/code';
import { CodeField } from '@/features/auth/CodeUi';
import { Button, ErrorBanner, Field, type FieldRef } from '@/components/ui';
import { Hint, Icon, Section, StackScreen } from '@/features/account/AccountUi';
import { MIN_TOUCH, space, type Theme, type ThemePreference } from '@/theme/theme';
import { useStyles, useTheme, useThemePreference } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { LanguageSettings } from '@/i18n/ForeignPrice';

const OPTIONS: { value: ThemePreference; label: string; sub?: string; icon: 'theme-light-dark' | 'white-balance-sunny' | 'weather-night' }[] = [
  { value: 'system', label: 'Sistem', sub: 'Telefonun ayarını izler', icon: 'theme-light-dark' },
  { value: 'light', label: 'Açık', icon: 'white-balance-sunny' },
  { value: 'dark', label: 'Koyu', icon: 'weather-night' },
];

const makeStyles = ({ color, radius }: Theme) => StyleSheet.create({
  radio: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: MIN_TOUCH + 8, paddingVertical: space.sm, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant },
  radioOn: { borderColor: color.primary, backgroundColor: color.surfaceContainer },
  grow: { flex: 1 },
});

export default function Settings() {
  const { clearSession, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { t } = useT();
  const { preference, setPreference } = useThemePreference();
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [emailCode, setEmailCode] = useState('');

  /** D72: the code sent to the new address confirms the change; every session ends, so sign in again. */
  async function confirmEmailChange() {
    setEmailBusy(true); setEmailError(null);
    try { await api.post('/api/me/email/confirm', { code: emailCode }); await clearSession(); }
    catch (e) { setEmailError(e instanceof Error ? t(e.message) : t('Kod doğrulanamadı')); setCodeFailed(n => n + 1); }
    finally { setEmailBusy(false); }
  }

  const [codeFailed, setCodeFailed] = useState(0);
  const newEmailRef = useRef<FieldRef>(null);
  const emailPasswordRef = useRef<FieldRef>(null);
  async function requestEmailChange() {
    if (emailBusy) return;
    // dead buttons: pressable; names the first empty field, focuses it and announces it
    const gap = emailChangeGap({ newEmail, password: emailPassword });
    if (gap) { const text = t(gap.text); setEmailError(text); announceLegalMissing(text); (gap.field === 'newEmail' ? newEmailRef : emailPasswordRef).current?.focus(); return; }
    setEmailBusy(true); setEmailError(null);
    try {
      await api.post('/api/me/email', { newEmail: newEmail.trim(), currentPassword: emailPassword });
      setPendingEmail(newEmail.trim().toLowerCase()); setEmailCode(''); setNewEmail(''); setEmailPassword('');
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setEmailError(t('Bu e-posta adresi zaten kullanılıyor'));
      else setEmailError(e instanceof Error ? t(e.message) : t('E-posta değiştirilemedi'));
    } finally { setEmailBusy(false); }
  }

  // D144 1: what is still open (server) before the password is asked; the password only when nothing blocks
  const [open, setOpen] = useState<OpenBusiness | null>(null);
  const [points, setPoints] = useState(0);
  // D144 (hog): refunds on their way and open disputes warn, with a switch before the password
  const [disputes, setDisputes] = useState(0);
  const [warningsRead, setWarningsRead] = useState(false);
  const warnings = closingWarnings(open, disputes, t);
  // z6: what is open shows at once in the danger section, before "Hesabımı sil" is pressed
  const [ahead, setAhead] = useState<OpenBusiness | null>(null);
  useEffect(() => {
    let alive = true;
    api.get<OpenBusiness>(CLOSING_PATH).then((b) => { if (alive) setAhead(b); }).catch(() => { /* the button still checks */ });
    return () => { alive = false; };
  }, []);
  async function startClosing() {
    setBusy(true); setError(null);
    try {
      const [b, l, cases] = await Promise.all([api.get<OpenBusiness>(CLOSING_PATH), loyaltyApi.mine(1).catch(() => null), supportApi.myList().catch(() => null)]);
      setDisputes((cases ?? []).filter((c) => c.status !== 'CLOSED' && c.subject === OBJECTION_TOPIC && !!c.orderId).length);
      setWarningsRead(false);
      setOpen(b); setPoints(l?.points ?? 0); setConfirming(true);
    } catch (e) {
      setError(e instanceof Error ? t(e.message) : t('Açık siparişleriniz şu an kontrol edilemiyor. Lütfen biraz sonra tekrar deneyin.'));
    } finally { setBusy(false); }
  }

  async function deleteAccount() {
    setBusy(true); setError(null);
    try { await api.del('/api/me', { password }); await clearSession(); router.replace('/hesap-kapatildi' as Href); }
    catch (e) {
      if (e instanceof ApiError && e.status === 409) { setPassword(''); setOpen(await api.get<OpenBusiness>(CLOSING_PATH).catch(() => null)); }
      else if (e instanceof ApiError && e.status === 400) setError(t('Şifre hatalı'));
      else if (e instanceof ApiError && e.status === 422 && e.message.startsWith('SOLE_OWNER')) setError(t('Hesabınızı silmeden önce organizasyonunuzun sahipliğini devretmelisiniz.'));
      else setError(e instanceof Error ? t(e.message) : t('Hesap silinemedi'));
    } finally { setBusy(false); }
  }
  return (
    <StackScreen title={t('Ayarlar')}>
      <Section>
        <LanguageSettings />
      </Section>
      <Section title={t(PERSONAL_DATA_TITLE)}>
        <Hint>{t(PERSONAL_DATA_TEXT)}</Hint>
        <Button kind="secondary" title={t(PERSONAL_DATA_TITLE)} onPress={() => router.push(PERSONAL_DATA_PATH_APP as Href)} />
      </Section>
      <Section title={t('Görünüm')}>
        {OPTIONS.map((o) => {
          const checked = preference === o.value;
          return (
            <Pressable key={o.value} accessibilityRole="radio" accessibilityLabel={t(o.label)} accessibilityState={{ checked }} onPress={() => setPreference(o.value)} style={[s.radio, checked && s.radioOn]}>
              <Icon name={o.icon} tint={checked ? color.primary : color.onSurfaceVariant} />
              <View style={s.grow}>
                <Text style={[type.bodyLg, { color: color.onSurface }]}>{t(o.label)}</Text>
                {o.sub ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t(o.sub)}</Text> : null}
              </View>
              <Icon name={checked ? 'radiobox-marked' : 'radiobox-blank'} tint={checked ? color.primary : color.outline} />
            </Pressable>
          );
        })}
      </Section>
      <Hint>{t('Adınızı ve şifrenizi Profil sekmesinden değiştirebilirsiniz.')}</Hint>
      <Button kind="secondary" title={t('Çıkış yap')} onPress={() => { void logout(logoutExit(pathname) === 'home' ? () => leaveForPlanner(router) : undefined); }} />
      <Section title={t('E-posta adresini değiştir')}>
        {pendingEmail ? (
          <>
            <Hint>{t('Yeni gelen kutunuzu kontrol edin: {email} adresine 6 haneli bir kod gönderdik (15 dakika geçerli). Onaylayana kadar mevcut adresinizle giriş yapabilirsiniz, onaydan sonra yeniden giriş yapmanız gerekir.', { email: pendingEmail })}</Hint>
            <CodeField label={t('E-posta değişikliği kodu')} value={emailCode} onChange={setEmailCode} clearOn={codeFailed} />
            <ErrorBanner message={emailError} />
            <Button title={emailBusy ? t('Doğrulanıyor...') : t('Kodu onayla')} disabled={emailBusy || !isCompleteCode(emailCode)} onPress={confirmEmailChange} />
            <Button kind="secondary" title={t('Başka bir adres gir')} onPress={() => { setPendingEmail(null); setEmailError(null); }} />
          </>
        ) : (
          <>
            <Field ref={newEmailRef} label={t('Yeni e-posta')} value={newEmail} onChangeText={setNewEmail} keyboardType="email-address" />
            <Field ref={emailPasswordRef} label={t('Mevcut şifreniz')} value={emailPassword} onChangeText={setEmailPassword} secureTextEntry />
            <ErrorBanner message={emailError} />
            <Button title={t('Doğrulama kodu gönder')} disabled={emailBusy} onPress={requestEmailChange} />
          </>
        )}
      </Section>
      <Section>
        <Hint>{t(WHAT_IS_DELETED_TEXT)}</Hint>
        <Hint>{t(WHAT_STAYS_TEXT)}</Hint>
        {!confirming ? <>{ahead ? <ClosingOverview business={ahead} points={0} /> : null}<Hint>{t(PERSONAL_DATA_BEFORE_CLOSING)}</Hint><Button kind="secondary" title={t(PERSONAL_DATA_TITLE)} onPress={() => router.push(PERSONAL_DATA_PATH_APP as Href)} /><Button kind="danger" title={t('Hesabımı sil')} disabled={busy} onPress={() => void startClosing()} /><ErrorBanner message={error} /></>
          : open?.blocking ? <ClosingOverview business={open} points={points} onLater={() => { setConfirming(false); setOpen(null); }} /> : (
          <>
            {open ? <ClosingOverview business={open} points={points} onLater={() => { setConfirming(false); setOpen(null); }} /> : null}
            {warnings.length > 0 ? (
              <View testID="closing-warnings">
                {warnings.map((w) => <Hint key={w}>{w}</Hint>)}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
                  <Switch value={warningsRead} onValueChange={setWarningsRead} accessibilityLabel={t(WARNINGS_READ_TEXT)} />
                  <Text style={{ flex: 1 }}>{t(WARNINGS_READ_TEXT)}</Text>
                </View>
              </View>
            ) : null}
            <Field label={t('Şifreniz')} value={password} onChangeText={setPassword} secureTextEntry />
            <ErrorBanner message={error} />
            <Button kind="danger" title={t('Hesabı kalıcı olarak sil')} disabled={busy || !password || (warnings.length > 0 && !warningsRead)} onPress={deleteAccount} />
            <Button kind="secondary" title={t('Vazgeç')} onPress={() => { setConfirming(false); setPassword(''); }} />
          </>
        )}
      </Section>
    </StackScreen>
  );
}
