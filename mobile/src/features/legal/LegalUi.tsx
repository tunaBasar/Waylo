/** Rendering of the draft legal texts in the app (DECISIONS-3112 6.1), same content as the web pages. */
import { StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';
import { fillCompany } from './legalCompany';
import { LEGAL_DRAFT_NOTE, type LegalSection } from './legalTexts';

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
});
