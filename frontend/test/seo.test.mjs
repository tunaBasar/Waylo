import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(file) {
  const source = await readFile(new URL(`../src/lib/${file}`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('indexing is off unless the setting is exactly true', async () => {
  const s = await load('seo.ts');
  assert.equal(s.indexingEnabled({}), false);
  assert.equal(s.indexingEnabled({ WAYLO_PUBLIC_INDEXING: 'false' }), false);
  assert.equal(s.indexingEnabled({ WAYLO_PUBLIC_INDEXING: 'yes' }), false);
  assert.equal(s.indexingEnabled({ WAYLO_PUBLIC_INDEXING: ' TRUE ' }), true);
});

test('robots: closed in the default setting, open with the private pages out in production', async () => {
  const s = await load('seo.ts');
  assert.deepEqual(s.robotsRules(false, 'https://waylo.example'), { rules: [{ userAgent: '*', disallow: '/' }] });
  const open = s.robotsRules(true, 'https://waylo.example');
  assert.equal(open.sitemap, 'https://waylo.example/sitemap.xml');
  for (const p of ['/partner', '/admin', '/orders', '/cart', '/profile', '/quotes', '/api']) assert.ok(open.rules[0].disallow.includes(p), p);
  assert.ok(open.rules[0].disallow.some(d => d.includes('token=')));
  assert.ok(open.rules[0].disallow.some(d => d.includes('checkIn=')));
});

test('JSON-LD cannot be closed by a business text', async () => {
  const s = await load('seo.ts');
  const text = s.jsonLdText({ name: 'Otel </script><script>alert(1)</script> & <!-- x', line: 'a\u2028b' });
  assert.ok(!text.includes('<'));
  assert.ok(!text.includes('>'));
  assert.ok(!text.includes('&'));
  assert.ok(!text.includes('\u2028'));
  assert.equal(JSON.parse(text).name, 'Otel </script><script>alert(1)</script> & <!-- x');
});

test('hotel preview and Hotel data: name, city, stars, photo; a rating only with real reviews; no price', async () => {
  const s = await load('seo.ts');
  const h = { id: 'h1', name: 'Bağbozumu Konağı', city: 'Ürgüp', country: 'Turkey', address: 'Yunak Mh.', starRating: 4, description: 'Taş konak.', latitude: 38.6, longitude: 34.9, averageScore: null, reviewCount: 0, coverMediaId: 'm1' };
  const p = s.hotelPreview(h, 'https://api.example');
  assert.equal(p.title, 'Bağbozumu Konağı, Ürgüp');
  assert.match(p.description, /^4 yıldızlı otel · Ürgüp · Taş konak\.$/);
  assert.equal(p.image, 'https://api.example/api/hotels/h1/media/m1');
  assert.ok(!/₺|TL/.test(p.title + p.description));
  const ld = s.hotelJsonLd(h, 'https://waylo.example', 'https://api.example');
  assert.equal(ld['@type'], 'Hotel');
  assert.deepEqual(ld.starRating, { '@type': 'Rating', ratingValue: 4 });
  assert.equal(ld.aggregateRating, undefined);
  const rated = s.hotelJsonLd({ ...h, averageScore: 4.26, reviewCount: 7 }, 'https://waylo.example', 'https://api.example');
  assert.deepEqual(rated.aggregateRating, { '@type': 'AggregateRating', ratingValue: 4.3, reviewCount: 7, bestRating: 5, worstRating: 1 });
  const bare = s.hotelJsonLd({ id: 'h2', name: 'X', city: 'Y' }, 'https://w', 'https://a');
  assert.deepEqual(Object.keys(bare).sort(), ['@context', '@type', 'address', 'name', 'url']);
});

test('tour preview and TouristTrip: title, agency, days, city, offers per departure', async () => {
  const s = await load('seo.ts');
  const tour = { id: 't1', title: 'Kapadokya', summary: 'İki gün.', departureCity: 'İstanbul', places: ['Göreme'], days: 2, nights: 1, agencyName: 'Gezgin Rota', currency: 'TRY', photoUrls: ['/api/tours/t1/photos/p1'], priceAdult: 6900,
    departures: [{ date: '2027-02-19', priceAdult: null, free: 3 }, { date: '2027-03-01', priceAdult: 7200, free: 0 }] };
  const p = s.tourPreview(tour, 'https://api.example');
  assert.equal(p.title, 'Kapadokya');
  assert.equal(p.description, 'İstanbul kalkışlı, 2 gün · Gezgin Rota · İki gün.');
  assert.equal(p.image, 'https://api.example/api/tours/t1/photos/p1');
  const ld = s.tourJsonLd(tour, 'https://waylo.example', 'https://api.example');
  assert.equal(ld['@type'], 'TouristTrip');
  assert.equal(ld.offers.length, 2);
  assert.equal(ld.offers[0].price, 6900);
  assert.equal(ld.offers[1].availability, 'https://schema.org/SoldOut');
  assert.equal(s.tourJsonLd({ ...tour, departures: [] }, 'https://w', 'https://a').offers, undefined);
});

test('preview fields: canonical without query, card with the picture', async () => {
  const s = await load('seo.ts');
  const f = s.previewFields({ title: 'A', description: 'B', image: 'https://api/x.jpg', path: '/hotels/h1' }, 'https://waylo.example', 'tr_TR');
  assert.deepEqual(f.title, { absolute: 'A | Waylo' });
  assert.equal(f.alternates.canonical, 'https://waylo.example/hotels/h1');
  assert.equal(f.openGraph.images[0].url, 'https://api/x.jpg');
  assert.equal(f.twitter.card, 'summary_large_image');
});

test('sitemap: public pages, cities, hotels and tours, nothing private', async () => {
  const m = await load('sitemap.ts');
  const e = m.sitemapEntries('https://w', { hotels: [{ id: 'h1', updatedAt: '2026-12-08T10:00:00Z' }], tours: [{ id: 't1' }], cities: ['İstanbul'] });
  const urls = e.map(x => x.url);
  assert.ok(urls.includes('https://w/'));
  assert.ok(urls.includes('https://w/hotels/h1'));
  assert.ok(urls.includes('https://w/turlar/t1'));
  assert.ok(urls.includes('https://w/hotels?city=%C4%B0stanbul'));
  assert.ok(!urls.some(u => /\/(partner|admin|orders|cart|profile|quotes)/.test(u)));
});
