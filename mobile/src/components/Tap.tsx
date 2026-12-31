import { forwardRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, View, type PressableProps, type PressableStateCallbackType, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/theme/ThemeContext';
import type { Theme } from '@/theme/theme';

/**
 * Drop-in Pressable with press feedback (TRIP-FLOW-CONTRACT §4): while pressed a state layer tints the element at once
 * (same frame as onPressIn), Android also gets a ripple. `tone="onColor"` darkens filled buttons, `scale` shrinks to 0.98.
 */
export type TapTone = 'surface' | 'onColor' | 'none';
export type TapProps = PressableProps & { tone?: TapTone; scale?: boolean };

export function stateLayerColor(theme: Pick<Theme, 'name'>, tone: TapTone): string {
  if (tone === 'none') return 'transparent';
  if (tone === 'onColor') return 'rgba(0,0,0,0.16)';
  return theme.name === 'dark' ? 'rgba(241,245,249,0.12)' : 'rgba(36,25,22,0.10)';
}

export const PRESSED_SCALE = 0.98;

/** aria-pressed is not in RN's typings, react-native-web renders it. */
type Aria = Partial<Record<'aria-selected' | 'aria-pressed' | 'aria-expanded' | 'aria-busy' | 'aria-disabled', boolean>> & { 'aria-checked'?: boolean | 'mixed' };

/**
 * accessibilityState as aria-* props: react-native-web 0.21 ignores accessibilityState, so a screen reader on the web
 * build never heard "checked", "selected" or "expanded" (live run 5, amenity checkboxes). Explicit aria-* props win.
 */
export function ariaOfState(state: PressableProps['accessibilityState'], role?: string | null): Aria {
  if (!state) return {};
  // "selected" means checked for a radio or checkbox, pressed for a toggle button, selected only for tabs and options
  // (axe: aria-selected is not allowed on button or radio, a radio needs aria-checked).
  const r = role ?? 'button';
  const selectedAs = ['tab', 'option', 'row', 'gridcell', 'treeitem'].includes(r) ? 'aria-selected'
    : ['radio', 'checkbox', 'switch', 'menuitemradio', 'menuitemcheckbox'].includes(r) ? 'aria-checked' : 'aria-pressed';
  const checked = state.checked !== undefined ? state.checked : selectedAs === 'aria-checked' ? state.selected : undefined;
  return {
    ...(checked !== undefined ? { 'aria-checked': checked } : {}),
    ...(state.selected !== undefined && selectedAs !== 'aria-checked' ? { [selectedAs]: state.selected } : {}),
    ...(state.expanded !== undefined ? { 'aria-expanded': state.expanded } : {}),
    ...(state.busy !== undefined ? { 'aria-busy': state.busy } : {}),
    ...(state.disabled !== undefined ? { 'aria-disabled': state.disabled } : {}),
  };
}

export const Tap = forwardRef<ComponentRef<typeof Pressable>, TapProps>(function Tap({ tone = 'surface', scale = false, style, children, android_ripple, disabled, onPressIn, onPressOut, ...rest }, ref) {
  const theme = useTheme();
  const layer = stateLayerColor(theme, tone);
  // Own pressed state: set in the onPressIn handler, so every platform (and tests) see the same tint frame.
  const [down, setDown] = useState(false);
  const pressed = down && !disabled;
  const st: PressableStateCallbackType = { pressed, hovered: false, focused: false } as PressableStateCallbackType;
  const base = typeof style === 'function' ? style(st) : style;
  const finalStyle: StyleProp<ViewStyle> = pressed && scale ? [base, { transform: [{ scale: PRESSED_SCALE }] }] : base;
  const flat = StyleSheet.flatten(finalStyle) ?? {};
  return (
    <Pressable ref={ref} disabled={disabled} {...(ariaOfState(rest.accessibilityState, rest.role ?? rest.accessibilityRole) as Partial<PressableProps>)} {...rest}
      onPressIn={(e) => { setDown(true); onPressIn?.(e); }}
      onPressOut={(e) => { setDown(false); onPressOut?.(e); }}
      android_ripple={android_ripple ?? (tone === 'none' ? undefined : { color: layer, foreground: true })}
      style={finalStyle}>
      {typeof children === 'function' ? children(st) : children}
      {pressed && tone !== 'none' ? (
        <View pointerEvents="none" testID="tap-state-layer"
          style={[StyleSheet.absoluteFill, { backgroundColor: layer, borderRadius: flat.borderRadius ?? 0 }]} />
      ) : null}
    </Pressable>
  );
});

/** Lets a file switch with one import line: `import { Pressable } from '@/components/Tap'`. */
export { Tap as Pressable };
