import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// 11.12 emulator: with expo-router 58 a tab declared with `href: null` redirects to the first tab, so the D103 layout's
// hidden cart, flights, cars and bus tabs could not be opened (router.navigate('/cart') landed on Ana Sayfa and the
// purchase flow stopped at the car step). The custom BottomBar already draws only the five bar items, so the other
// tab routes must stay plain Tabs.Screen entries.
test('no tab route is hidden with href: null (it would redirect to Ana Sayfa)', () => {
  const src = readFileSync(join(__dirname, '../src/app/(tabs)/_layout.tsx'), 'utf8');
  const screens = src.split('\n').filter((l) => l.includes('<Tabs.Screen'));
  expect(screens.map((l) => /name="(\w+)"/.exec(l)?.[1])).toEqual(
    expect.arrayContaining(['plan', 'hotels', 'flights', 'cars', 'bus', 'cart', 'orders', 'favourites', 'profile']),
  );
  expect(screens.filter((l) => /href:\s*null/.test(l))).toEqual([]);
});
