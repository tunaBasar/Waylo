/** DECISIONS-3112 6.1: list of the draft legal texts, opened from Hesap (same list as the web /yasal). */
import { Stack, useRouter, type Href } from 'expo-router';
import { Screen } from '@/components/ui';
import { NavRow, Section } from '@/features/account/AccountUi';
import { DraftNote } from '@/features/legal/LegalUi';
import { LEGAL_INDEX_TITLE, LEGAL_PAGES } from '@/features/legal/legalTexts';

export default function LegalIndex() {
  const router = useRouter();
  return (
    <Screen>
      <Stack.Screen options={{ title: LEGAL_INDEX_TITLE }} />
      <DraftNote />
      <Section>
        {LEGAL_PAGES.map((p, n) => (
          <NavRow key={p.slug} icon="file-document-outline" label={p.title}
            onPress={() => router.push(`/yasal/${p.slug}` as Href)} last={n === LEGAL_PAGES.length - 1} />
        ))}
      </Section>
    </Screen>
  );
}
