import { Text } from 'react-native';
import { useT } from '@/i18n/LanguageContext';
import { useTheme } from '@/theme/ThemeContext';

/**
 * Text a business wrote itself (tour title and programme, hotel description and room names) stays as written, no machine
 * translation. English readers get one line that says so; Turkish readers see nothing (twin of the web component).
 */
export function SourceLanguageNote({ by }: { by: 'agency' | 'hotel' | 'company' }) {
  const { t, lang } = useT();
  const { color, type } = useTheme();
  if (lang === 'tr') return null;
  return (
    <Text testID="source-language-note" style={[type.labelSm, { color: color.onSurfaceVariant, fontStyle: 'italic' }]}>
      {t(by === 'agency' ? 'Acentenin Türkçe yazdığı metin.' : by === 'company' ? 'Firmanın Türkçe yazdığı metin.' : 'Otelin Türkçe yazdığı metin.')}
    </Text>
  );
}
