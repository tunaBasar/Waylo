import { Text } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '@/components/ui';
import { Section, StackScreen } from '@/features/account/AccountUi';
import { CAR_DEPOSIT_HELP, CAR_DEPOSIT_HELP_TITLE } from '@/features/cars/depositHelp';
import { useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

/** i6, i2, s2: twin of the web /yardim/arac-hasar-depozito page. */
export default function CarDepositHelpScreen() {
  const { t } = useT();
  const { color, type } = useTheme();
  const router = useRouter();
  return (
    <StackScreen title={t(CAR_DEPOSIT_HELP_TITLE)}>
      {CAR_DEPOSIT_HELP.map((sec) => (
        <Section key={sec.title} title={t(sec.title)}>
          {sec.body.map((p) => <Text key={p} style={[type.bodyMd, { color: color.onSurface }]}>{t(p)}</Text>)}
        </Section>
      ))}
      <Button kind="secondary" title={t('Destek taleplerim')} onPress={() => router.push('/support' as never)} />
    </StackScreen>
  );
}
