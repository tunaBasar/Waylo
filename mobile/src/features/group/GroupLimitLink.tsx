import { useT } from '@/i18n/LanguageContext';
import { Text } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Pressable } from '@/components/Tap';
import { MIN_TOUCH } from '@/theme/theme';
import { useTheme } from '@/theme/ThemeContext';
import { GROUP_LIMIT_LINK_TEXT } from './groupRequest';

/** DECISIONS-3112-CONTRACT 7.2 (twin of the web GroupLimitLink): at the limits of the search forms, opens the group request. */
export function GroupLimitLink() {
  const { t } = useT();
  const router = useRouter();
  const { color, type } = useTheme();
  return (
    <Pressable accessibilityRole="link" onPress={() => router.push('/kurumsal' as Href)} testID="group-limit-link"
      style={({ pressed }) => [{ minHeight: MIN_TOUCH, justifyContent: 'center' }, pressed && { opacity: 0.7 }]}>
      <Text style={[type.labelLg, { color: color.primary, textDecorationLine: 'underline' }]}>{t(GROUP_LIMIT_LINK_TEXT)}</Text>
    </Pressable>
  );
}
