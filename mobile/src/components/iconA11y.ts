// Icon glyphs on the web build (a11y sweep 31.12): @expo/vector-icons draws an icon as a Text with a private-use glyph.
// The app hides decorative icons with accessibilityElementsHidden / importantForAccessibility="no", which work on phones
// but react-native-web ignores, so a screen reader read "󰗡 Onaylandı". One patch here instead of 110 call sites: on the
// web an icon hidden that way also gets aria-hidden. Imported once by app/_layout.tsx.
import { cloneElement, isValidElement, type ReactElement } from 'react';
import { Platform } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

type IconA11yProps = { accessibilityElementsHidden?: boolean; importantForAccessibility?: string; 'aria-hidden'?: boolean;
  accessibilityLabel?: string; 'aria-label'?: string; accessible?: boolean };

/**
 * True when the icon is decorative on the web build. i5 (01.01.2027): an icon without its own label is never worth
 * reading (the glyph is a private-use character, "󰭦"), so it is hidden unless it has a label or says accessible; the
 * button around it carries the name. An explicit aria-hidden wins.
 */
export function hiddenIcon(p: IconA11yProps): boolean {
  if (p['aria-hidden'] !== undefined) return false; // explicit choice wins
  if (p.accessibilityElementsHidden === true || p.importantForAccessibility === 'no' || p.importantForAccessibility === 'no-hide-descendants') return true;
  return !p.accessibilityLabel && !p['aria-label'] && p.accessible !== true;
}

type Renderable = { prototype: { render: (this: { props: IconA11yProps }) => unknown; __ariaPatched?: boolean } };

/** Wraps render() of an icon class once: hidden icons get aria-hidden on the element they render. */
export function patchIconClass(Icon: Renderable): void {
  const proto = Icon.prototype;
  if (proto.__ariaPatched) return;
  const render = proto.render;
  proto.render = function patched(this: { props: IconA11yProps }) {
    const el = render.call(this);
    return hiddenIcon(this.props) && isValidElement(el) ? cloneElement(el as ReactElement<IconA11yProps>, { 'aria-hidden': true }) : el;
  };
  proto.__ariaPatched = true;
}

if (Platform.OS === 'web') patchIconClass(MaterialCommunityIcons as unknown as Renderable);
