import { expect, test } from '@playwright/test';
import { api, loadState } from './helpers';

// D131: link previews and structured data of a hotel and a tour, the closed robots.txt and the noindex header of a
// stack without WAYLO_PUBLIC_INDEXING (the default of test and staging).
test('seo: hotel and tour previews with JSON-LD; robots closed and noindex by default', async ({ request, page }) => {
  const s = loadState();
  const hotel = await (await request.get(`/hotels/${s.hotelId}`)).text();
  expect(hotel).toContain(`<meta property="og:title" content="${s.hotelName}, ${s.hotelCity}"/>`);
  expect(hotel).toMatch(/<link rel="canonical" href="[^"]*\/hotels\/[0-9a-f-]{36}"\/>/);
  // the public page renders on the server (SurfaceGuard, c7619b3a): the JSON-LD is in the raw HTML
  expect(hotel).toMatch(/<script type="application\/ld\+json">[^<]*"@type":"Hotel"/);
  await page.goto(`/hotels/${s.hotelId}`);
  const ld = page.locator('script[type="application/ld+json"]').first();
  await expect(ld).toBeAttached();
  const data = JSON.parse((await ld.textContent()) ?? '{}');
  expect(data['@type']).toBe('Hotel');
  expect(data.name).toBe(s.hotelName);
  expect(data.aggregateRating).toBeUndefined(); // the fixture hotel has no reviews

  const tours = await api<{ items: { id: string; title: string }[] }>('GET', '/api/tours?size=1');
  if (tours.data.items.length) {
    const tour = await (await request.get(`/turlar/${tours.data.items[0].id}`)).text();
    expect(tour).toContain('property="og:title"');
    expect(tour).toMatch(/<script type="application\/ld\+json">[^<]*"@type":"TouristTrip"/);
    await page.goto(`/turlar/${tours.data.items[0].id}`);
    expect(JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent()) ?? '{}')['@type']).toBe('TouristTrip');
  }

  const robots = await request.get('/robots.txt');
  expect(await robots.text()).toMatch(/Disallow: \/\s*$/m);
  expect((await request.get('/')).headers()['x-robots-tag']).toBe('noindex, nofollow');
  expect(await (await request.get('/sitemap.xml')).text()).not.toContain('<loc>');
});
