import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { announce } from '@/a11y/focus';
import { usePathname } from 'expo-router';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MIN_TOUCH, space } from '@/theme/tokens';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

/** `form`: a form message (y10/y5/i2): gone when the screen changes or the form calls clearForm() once the field is right. */
export type ToastOptions = { actionLabel?: string; onAction?: () => void; form?: boolean };
type ToastApi = { show(message: string, opts?: ToastOptions): void; clearForm(): void };
type Item = { id: number; message: string } & ToastOptions;

export const TOAST_DURATION_MS = 4000;
/** Clears the bottom tab bar (64 pt bar + floating gap). */
const TAB_BAR_CLEARANCE = 80;

const ToastCtx = createContext<ToastApi>({ show: () => {}, clearForm: () => {} });

/** One toast at a time: a newer message replaces the shown one. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<Item | null>(null);
  const seq = useRef(0);
  const show = useCallback((message: string, opts?: ToastOptions) => {
    seq.current += 1;
    setItem({ id: seq.current, message, ...opts });
    announce(message); // i5: the one live region of the app (web build), AccessibilityInfo on phones
  }, []);
  const clearForm = useCallback(() => setItem((cur) => (cur?.form ? null : cur)), []);
  const api = useMemo<ToastApi>(() => ({ show, clearForm }), [show, clearForm]);
  // a form message never follows the user to another screen (login, register, ...)
  const path = usePathname();
  useEffect(() => { clearForm(); }, [path, clearForm]); // eslint-disable-line react-hooks/set-state-in-effect
  const hide = useCallback((id: number) => setItem((cur) => (cur?.id === id ? null : cur)), []);
  return (
    <ToastCtx.Provider value={api}>
      {children}
      {item ? <ToastView key={item.id} item={item} onHide={hide} /> : null}
    </ToastCtx.Provider>
  );
}

export const useToast = (): ToastApi => useContext(ToastCtx);

function ToastView({ item, onHide }: { item: Item; onHide: (id: number) => void }) {
  const insets = useSafeAreaInsets();
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const [anim] = useState(() => new Animated.Value(0));
  const { id } = item;
  useEffect(() => {
    Animated.timing(anim, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    const t = setTimeout(() => {
      Animated.timing(anim, { toValue: 0, duration: 150, useNativeDriver: true }).start(() => onHide(id));
    }, TOAST_DURATION_MS);
    return () => clearTimeout(t);
  }, [anim, id, onHide]);
  const act = () => { item.onAction?.(); onHide(id); };
  return (
    <View pointerEvents="box-none" style={[s.wrap, { bottom: insets.bottom + TAB_BAR_CLEARANCE }]}>
      <Animated.View accessibilityLiveRegion="polite" testID="toast"
        style={[s.toast, { opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}>
        <Text style={s.msg}>{item.message}</Text>
        {item.actionLabel && item.onAction ? (
          <Pressable accessibilityRole="button" accessibilityLabel={item.actionLabel} onPress={act} hitSlop={8}
            android_ripple={{ color: color.outline, borderless: false }}
            style={({ pressed }) => [s.action, pressed && { opacity: 0.6 }]}>
            <Text style={s.actionText}>{item.actionLabel}</Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

// Inverse surface: dark on the light theme, light on the dark theme.
const makeStyles = ({ color, type, radius, name }: Theme) => StyleSheet.create({
  wrap: { position: 'absolute', left: space.lg, right: space.lg, alignItems: 'center' },
  toast: {
    width: '100%', maxWidth: 440, flexDirection: 'row', alignItems: 'center', gap: space.md,
    backgroundColor: name === 'light' ? color.onSurface : color.surfaceHigh,
    borderRadius: radius.md, paddingLeft: space.lg, paddingRight: space.sm, paddingVertical: space.xs, minHeight: 48,
  },
  msg: { ...type.bodyMd, flex: 1, paddingVertical: space.sm, color: name === 'light' ? color.surface : color.onSurface },
  action: { minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.sm },
  actionText: { ...type.labelLg, color: name === 'light' ? color.onPrimaryContainer : color.primary },
});
