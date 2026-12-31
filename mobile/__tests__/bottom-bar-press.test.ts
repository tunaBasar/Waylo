import { barLabelSize, barPressAction } from '@/components/bottomBarMap';

// 11.12 mobile web spec: on an order detail (/orders/<id>, inside the Seyahatlerim tab's own stack), tapping
// "Seyahatlerim" again kept the detail open; it now goes back to the list, as on iOS and Android.
test('another tab opens', () => {
  expect(barPressAction(false, '/plan', '/orders')).toBe('open');
  expect(barPressAction(false, '/orders/abc', '/plan')).toBe('open');
});

test('the active tab showing a deeper screen goes back to its first screen', () => {
  expect(barPressAction(true, '/orders/0d6e1c2a-7d6f-4f6b-9a37-2f0b8c7d9e10', '/orders')).toBe('popToTop');
});

test('the active tab at its first screen stays', () => {
  expect(barPressAction(true, '/orders', '/orders')).toBe('none');
  expect(barPressAction(true, '/plan', '/plan')).toBe('none');
});

test('a sibling path that only starts with the same letters is not a deeper screen', () => {
  expect(barPressAction(true, '/ordersx', '/orders')).toBe('none');
});

// Live 31.12: at 412 px the active "Seyahatlerim" was cut. 12 letters at about 0.6 em must fit a fifth of the bar.
test('the tab labels fit their fifth of the bar at 360 and 412 px', () => {
  for (const w of [320, 360, 390, 412, 600]) {
    const size = barLabelSize(w);
    expect(size).toBeGreaterThanOrEqual(10);
    if (w >= 360) expect(12 * 0.6 * size).toBeLessThanOrEqual(w / 5 + 0.01);
  }
  expect(barLabelSize(412)).toBeGreaterThan(barLabelSize(360));
  expect(barLabelSize(1200)).toBe(13);
});
