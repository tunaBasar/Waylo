import { createElement } from 'react';
import { hiddenIcon, patchIconClass } from '@/components/iconA11y';

describe('icon glyphs hidden on the web build too (a11y sweep 31.12)', () => {
  it('hides what the phone props hide, an explicit aria-hidden wins', () => {
    expect(hiddenIcon({ accessibilityElementsHidden: true })).toBe(true);
    expect(hiddenIcon({ importantForAccessibility: 'no' })).toBe(true);
    expect(hiddenIcon({ importantForAccessibility: 'no-hide-descendants' })).toBe(true);
    // i5: an icon without a label is decorative too (the glyph would be read as "󰭦")
    expect(hiddenIcon({})).toBe(true);
    expect(hiddenIcon({ accessibilityLabel: 'Uyarı' })).toBe(false);
    expect(hiddenIcon({ 'aria-label': 'Uyarı' })).toBe(false);
    expect(hiddenIcon({ accessible: true })).toBe(false);
    expect(hiddenIcon({ accessibilityElementsHidden: true, 'aria-hidden': false })).toBe(false);
  });

  it('patches render once: a hidden icon renders with aria-hidden, a labelled one stays as it was', () => {
    class FakeIcon { props: Record<string, unknown> = {}; render() { return createElement('span', { 'data-x': 1 }); } }
    patchIconClass(FakeIcon as never);
    patchIconClass(FakeIcon as never); // second call is a no-op
    const hidden = Object.assign(new FakeIcon(), { props: { accessibilityElementsHidden: true } }).render() as { props: Record<string, unknown> };
    const shown = Object.assign(new FakeIcon(), { props: { accessibilityLabel: 'Uyarı' } }).render() as { props: Record<string, unknown> };
    expect(hidden.props['aria-hidden']).toBe(true);
    expect(shown.props['aria-hidden']).toBeUndefined();
  });
});
