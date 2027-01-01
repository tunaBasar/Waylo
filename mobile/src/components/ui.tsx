import { useEffect, useRef, useState } from 'react';
import { Tap } from '@/components/Tap';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import type { ComponentRef, ReactNode, Ref } from 'react';
import type { AsyncState } from '@/features/useAsync';
import { space } from '@/theme/tokens';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import type { Theme } from '@/theme/theme';
import { useT } from '@/i18n/LanguageContext';


export function Screen({ children, scroll = true, scrollRef }: { children: ReactNode; scroll?: boolean; scrollRef?: Ref<ComponentRef<typeof ScrollView>> }) {
  const s = useStyles(makeStyles);
  return scroll
    ? <ScrollView ref={scrollRef} style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>
    : <View style={[s.screen, s.content]}>{children}</View>;
}

export const Title = ({ children }: { children: ReactNode }) => { const s = useStyles(makeStyles); return <Text style={s.title}>{children}</Text>; };
export const Muted = ({ children }: { children: ReactNode }) => { const s = useStyles(makeStyles); return <Text style={s.muted}>{children}</Text>; };
export const Card = ({ children }: { children: ReactNode }) => { const s = useStyles(makeStyles); return <View style={s.card}>{children}</View>; };

export type ButtonKind = 'primary' | 'secondary' | 'danger';

/**
 * Pressed: darker tone + 0.98 scale in the same frame, Android ripple. `loading` (or an onPress that returns a promise)
 * shows a spinner in place of the label at the same width and ignores further presses until it settles.
 */
export function Button({ title, onPress, disabled, kind = 'primary', loading, busyTitle }: {
  title: string; onPress: () => void | Promise<unknown>; disabled?: boolean; kind?: ButtonKind; loading?: boolean;
  /** y10 slow network: a visible text while busy ("Aranıyor...") instead of the spinner alone */
  busyTitle?: string;
}) {
  const { color } = useTheme();
  const { t } = useT();
  const s = useStyles(makeStyles);
  const [running, setRunning] = useState(false);
  const busyRef = useRef(false);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  const busy = !!loading || running;
  const off = !!disabled;
  // Disabled keeps its kind (a faded primary is still "the" action); secondary is outlined, never a grey fill.
  const bg = kind === 'primary' ? color.primary : kind === 'danger' ? color.error : 'transparent';
  const fg = kind === 'primary' ? color.onPrimary : kind === 'danger' ? color.onError : color.primary;
  const press = () => {
    if (busyRef.current || busy) return;
    const r = onPress();
    if (r && typeof (r as Promise<unknown>).then === 'function') {
      busyRef.current = true;
      setRunning(true);
      const end = () => { busyRef.current = false; if (mounted.current) setRunning(false); };
      (r as Promise<unknown>).then(end, end);
    }
  };
  return (
    <Tap accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: off, busy }} disabled={off} onPress={press}
      tone={kind === 'secondary' ? 'surface' : 'onColor'} scale={!off && !busy}
      style={[s.btn, { backgroundColor: bg, opacity: off ? 0.45 : 1 }, kind === 'secondary' && s.btnSecondary]}>
      <Text style={[s.btnText, { color: fg, opacity: busy && !busyTitle ? 0 : 1 }]} numberOfLines={2}>{busy && busyTitle ? busyTitle : title}</Text>
      {busy && !busyTitle ? <ActivityIndicator color={fg} style={StyleSheet.absoluteFill} accessibilityLabel={t('Yükleniyor')} /> : null}
    </Tap>
  );
}

export type FieldRef = ComponentRef<typeof TextInput>;

export function Field({ label, onFocus, onBlur, style, ref, ...p }: { label: string; ref?: Ref<FieldRef> } & TextInputProps) {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: space.xs }}>
      <Text style={s.label}>{label}</Text>
      <TextInput ref={ref} accessibilityLabel={label} placeholderTextColor={color.outline} autoCapitalize="none" selectionColor={color.primary}
        style={[s.input, focused && { borderColor: color.primary }, style]}
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); onBlur?.(e); }}
        {...p} />
    </View>
  );
}

/** Quiet helper text under a field: a rule or tip, never an error. */
export const FieldHint = ({ children }: { children: ReactNode }) => { const s = useStyles(makeStyles); return <Text style={s.hint}>{children}</Text>; };

/** Error under a field: error colour + icon, announced. Renders nothing without a message. */
export function FieldError({ message }: { message: string | null | undefined }) {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  if (!message) return null;
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={s.fieldError}>
      <MaterialCommunityIcons name="alert-circle-outline" size={16} color={color.error} style={{ marginTop: 2 }} accessibilityElementsHidden importantForAccessibility="no" />
      <Text style={s.fieldErrorText}>{message}</Text>
    </View>
  );
}

export const ErrorBanner = ({ message }: { message: string | null }) => {
  const s = useStyles(makeStyles);
  return message ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={s.errorBanner}>{message}</Text> : null;
};

/** done: after the payment ("gerçek para çekilmedi", same text as web). */
export const TestBanner = ({ done = false }: { done?: boolean }) => { const s = useStyles(makeStyles); const { t } = useT(); return <Text style={s.testBanner}>{done ? t('TEST ÖDEME: gerçek para çekilmedi.') : t('TEST ÖDEME: gerçek para çekilmez.')}</Text>; };

/** Renders loading / offline / error / empty states, otherwise children(data). */
export function AsyncView<T>({ state, isEmpty, emptyText, loadingView, children }: {
  state: AsyncState<T>; isEmpty?: (d: T) => boolean; emptyText: string;
  /** Shown instead of the spinner while loading, e.g. skeleton cards with the list's own shape (D103). */
  loadingView?: ReactNode;
  children: (d: T) => ReactNode;
}) {
  const { color } = useTheme();
  const { t } = useT();
  const s = useStyles(makeStyles);
  if (state.loading) {
    if (loadingView) return <>{loadingView}</>;
    return <View style={s.center}><ActivityIndicator color={color.primary} accessibilityLabel={t('Yükleniyor')} /><Muted>{t('Yükleniyor...')}</Muted></View>;
  }
  if (state.error) {
    return (
      <View style={s.center}>
        <ErrorBanner message={state.offline ? t('Çevrimdışısınız. Fiyat ve müsaitlik için internet bağlantısı gerekir.') : state.error} />
        <Button title={t('Tekrar dene')} kind="secondary" onPress={state.reload} />
      </View>
    );
  }
  if (state.data == null || (isEmpty && isEmpty(state.data))) return <View style={s.center}><Muted>{emptyText}</Muted></View>;
  return <>{children(state.data)}</>;
}

const makeStyles = ({ color, type, radius, card }: Theme) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.xl, gap: space.md },
  title: { ...type.headlineLg, color: color.onSurface },
  muted: { ...type.bodyMd, color: color.onSurfaceVariant },
  card: { backgroundColor: card.backgroundColor, borderRadius: radius.lg, borderWidth: card.borderWidth, borderColor: card.borderColor, padding: space.lg, gap: space.sm },
  btn: { minHeight: 48, borderRadius: radius.md, paddingVertical: space.md, paddingHorizontal: space.lg, alignItems: 'center', justifyContent: 'center' },
  btnSecondary: { borderWidth: 1, borderColor: color.outline },
  hint: { ...type.bodyMd, color: color.onSurfaceVariant },
  fieldError: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xs },
  fieldErrorText: { ...type.bodyMd, flex: 1, color: color.error },
  btnText: { ...type.labelLg, textAlign: 'center' },
  label: { ...type.labelSm, color: color.onSurfaceVariant },
  input: { ...type.bodyLg, minHeight: 48, backgroundColor: color.surfaceLowest, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, paddingHorizontal: space.md, paddingVertical: space.sm, color: color.onSurface },
  errorBanner: { ...type.bodyMd, backgroundColor: color.errorContainer, color: color.onErrorContainer, padding: space.md, borderRadius: radius.md, overflow: 'hidden' },
  testBanner: { ...type.labelLg, backgroundColor: color.warningContainer, color: color.onWarningContainer, padding: space.sm, borderRadius: radius.md, overflow: 'hidden' },
  center: { alignItems: 'center', gap: space.md, paddingVertical: space.xxl },
});
