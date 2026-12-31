/** DECISIONS-3112 6.1: list of the draft legal texts, opened from Hesap (same list as the web /yasal). */
import { Stack, useRouter, type Href } from 'expo-router';
import { Screen } from '@/components/ui';
import { NavRow, Section } from '@/features/account/AccountUi';
import { DraftNote } from '@/features/legal/LegalUi';
import { useT } from '@/i18n/LanguageContext';
import { LEGAL_INDEX_TITLE, LEGAL_PAGES } from '@/features/legal/legalTexts';

export default function LegalIndex() {
  const router = useRouter();
  const { t } = useT();
  return (
    <Screen>
      <Stack.Screen options={{ title: t(LEGAL_INDEX_TITLE) }} />
      <DraftNote />
      <Section>
        {LEGAL_PAGES.map((p, n) => (
          <NavRow key={p.slug} icon="file-document-outline" label={t(p.title)}
            onPress={() => router.push(`/yasal/${p.slug}` as Href)} last={n === LEGAL_PAGES.length - 1} />
        ))}
      </Section>
    </Screen>
  );
}
