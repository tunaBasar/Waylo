/** z6 (Ece): after the closing the app shows what was erased and kept, instead of a silent login screen. */
import { useRouter, type Href } from 'expo-router';
import { Button } from '@/components/ui';
import { Hint, Section, StackScreen } from '@/features/account/AccountUi';
import { useT } from '@/i18n/LanguageContext';
import { ACCOUNT_CLOSED_MAIL_TEXT, ACCOUNT_CLOSED_TITLE, ACCOUNT_CLOSED_WHY_TEXT, WHAT_IS_DELETED_TEXT, WHAT_STAYS_TEXT } from '@/features/account/closing';

export default function AccountClosedScreen() {
  const { t } = useT();
  const router = useRouter();
  return (
    <StackScreen title={t(ACCOUNT_CLOSED_TITLE)}>
      <Section>
        <Hint>{t(WHAT_IS_DELETED_TEXT)}</Hint>
        <Hint>{`${t(WHAT_STAYS_TEXT)} ${t(ACCOUNT_CLOSED_WHY_TEXT)}`}</Hint>
        <Hint>{t(ACCOUNT_CLOSED_MAIL_TEXT)}</Hint>
        <Button title={t('Ana sayfaya dön')} onPress={() => router.replace('/' as Href)} />
      </Section>
    </StackScreen>
  );
}
