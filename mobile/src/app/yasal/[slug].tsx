/** DECISIONS-3112 6.1: one draft legal text, same content as the web page /yasal/{slug} (legalTexts twin). */
import { Stack, useLocalSearchParams } from 'expo-router';
import { Screen } from '@/components/ui';
import { EmptyNote } from '@/features/account/AccountUi';
import { DraftNote, LegalSections } from '@/features/legal/LegalUi';
import { useT } from '@/i18n/LanguageContext';
import { LEGAL_INDEX_TITLE, legalPage } from '@/features/legal/legalTexts';

export default function LegalText() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const page = legalPage(String(slug ?? ''));
  const { t } = useT();
  return (
    <Screen>
      <Stack.Screen options={{ title: t(page?.title ?? LEGAL_INDEX_TITLE) }} />
      <DraftNote />
      {page ? <LegalSections sections={page.sections} /> : <EmptyNote icon="file-document-outline" text={t('Bu metin bulunamadı.')} />}
    </Screen>
  );
}
