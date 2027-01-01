'use client';

import { useT } from '@/lib/i18n-context';

/**
 * Text a business wrote itself (tour title and programme, hotel description and room names) stays as written, no machine
 * translation. English readers get one line that says so; Turkish readers see nothing.
 */
export function SourceLanguageNote({ by, className = '' }: { by: 'agency' | 'hotel' | 'company'; className?: string }) {
  const { t, lang } = useT();
  if (lang === 'tr') return null;
  return (
    <p lang="en" className={`text-xs italic text-on-surface-variant ${className}`} data-testid="source-language-note">
      {t(by === 'agency' ? 'Acentenin Türkçe yazdığı metin.' : by === 'company' ? 'Firmanın Türkçe yazdığı metin.' : 'Otelin Türkçe yazdığı metin.')}
    </p>
  );
}
