/** Rendering of the draft legal texts in the app (DECISIONS-3112 6.1), same content as the web pages. */
import { StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Pressable } from '@/components/Tap';
import { subHeading } from '@/components/a11y';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';
import { fillCompany } from './legalCompany';
import { GUEST_NOTICE_TEXT, LEGAL_DRAFT_NOTE, LICENCE_NOTICE_TEXT, PRIVACY_LINK_TEXT, REGISTER_NOTICE_TEXT, type LegalSection } from './legalTexts';

const NOTICE = { guest: GUEST_NOTICE_TEXT, register: REGISTER_NOTICE_TEXT, licence: LICENCE_NOTICE_TEXT } as const;

/** DECISIONS-3112 6.2: information line with a link to the privacy notice (no box). */
export function LegalNotice({ kind }: { kind: keyof typeof NOTICE }) {
  const s = useStyles(makeStyles);
  const router = useRouter();
  return (
    <View testID={`legal-notice-${kind}`}>
      <Text style={s.notice}>{NOTICE[kind]}</Text>
      <Pressable accessibilityRole="link" accessibilityLabel={PRIVACY_LINK_TEXT} onPress={() => router.push('/yasal/gizlilik' as Href)} style={s.link}>
        <Text style={s.linkText}>{PRIVACY_LINK_TEXT}</Text>
      </Pressable>
    </View>
  );
}

export function DraftNote() {
  const s = useStyles(makeStyles);
  return (
    <View style={s.note} accessibilityRole="text" testID="legal-draft-note">
      <Text style={s.noteText}>{LEGAL_DRAFT_NOTE}</Text>
    </View>
  );
}

export function LegalSections({ sections }: { sections: LegalSection[] }) {
  const s = useStyles(makeStyles);
  return (
    <>
      {sections.map((x) => (
        <View key={x.title} style={s.section}>
          <Text {...subHeading} style={s.title}>{x.title}</Text>
          {x.body.map((p, n) => <Text key={n} style={s.body}>{fillCompany(p)}</Text>)}
        </View>
      ))}
    </>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  note: { backgroundColor: color.warningContainer, borderRadius: radius.md, padding: space.md, marginBottom: space.md },
  noteText: { ...type.labelLg, color: color.onWarningContainer },
  section: { marginBottom: space.md, gap: space.xs },
  title: { ...type.titleMd, color: color.onSurface },
  body: { ...type.bodyMd, color: color.onSurface },
  notice: { ...type.bodyMd, color: color.onSurfaceVariant },
  link: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  linkText: { ...type.labelLg, color: color.primary, textDecorationLine: 'underline' },
});
