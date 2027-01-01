/**
 * APP-WEB-PARITY (01.01.2027): every web/app pair that names its twin in the file header ("Twin of …", "twins: …") must
 * stay equal below the header comment, imports aside (web './api' vs app '@/api'). Pairs that are twins in behaviour but
 * not in text (platform code: hooks, storage, API clients) are listed in DIFFERENT_ON_PURPOSE with the reason; a new pair
 * is checked automatically.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

const root = join(__dirname, '..', '..');

const DIFFERENT_ON_PURPOSE: Record<string, string> = {
  'frontend/src/components/DateChangePanel.tsx|mobile/src/features/orders/DateChangePanel.tsx': 'screen components (DOM vs React Native)',
  'frontend/src/lib/support.ts|mobile/src/features/support/api.ts': 'platform API client around the shared support texts',
  'frontend/src/lib/legal-pay-gate.ts|mobile/src/features/legal/payGate.ts': 'web moves the focus into the DOM, the app announces',
  'frontend/src/lib/licence-way-out.ts|mobile/src/features/licence/wayOut.ts': 'platform paths (/profile#ehliyet vs /licence) and web-only cart texts',
  'frontend/src/lib/place-aliases.ts|mobile/src/features/places/placeAliases.ts': 'web PlaceOption vs app Suggestion rows',
  'frontend/src/lib/rebook.ts|mobile/src/features/orders/rebook.ts': 'platform routes (/hotels/{id}, /vehicles vs /hotel/{id}, /cars)',
  'frontend/src/lib/use-pay-watch.ts|mobile/src/features/orders/usePayWatch.ts': 'platform hook (browser online event vs app online state)',
  'frontend/src/lib/flight-child-fare.ts|mobile/src/features/flights/childFare.ts': 'the app wraps the hint in t0() for its text extractor',
  'frontend/src/components/DateChangeFlow.tsx|mobile/src/features/orders/DateChangeFlow.tsx': 'screen components (DOM vs React Native)',
  'frontend/src/lib/date-change-flow.ts|mobile/src/features/orders/dateChangeFlow.ts': 'platform storage (tab sessionStorage vs app memory) and routes',
  'frontend/src/lib/car-return.ts|mobile/src/features/orders/car-return.ts': 'web adds the company desk helpers (cancelled tab, deposit after return), the app has no company screens',
};

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name === 'node_modules') continue;
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(name)) out.push(relative(root, p));
  }
  return out;
}

function pairs(): [string, string][] {
  const found = new Set<string>();
  for (const f of [...walk(join(root, 'frontend/src')), ...walk(join(root, 'mobile/src'))]) {
    const head = readFileSync(join(root, f), 'utf8').slice(0, 1500);
    for (const m of head.matchAll(/[Tt]wins?(?: of|:)?[\s*]+`?((?:frontend|mobile)\/src\/[\w\-/.[\]()]+\.tsx?)`?/g)) {
      const other = m[1];
      if (other !== f && existsSync(join(root, other))) found.add([f, other].sort().join('|'));
    }
  }
  return [...found].sort().map((k) => k.split('|') as [string, string]);
}

/** The code of a file without comments, imports and the local t() stand-ins (web inline, app imported). */
const body = (p: string) => readFileSync(join(root, p), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .split('\n')
  .filter((l) => !/^\s*(import\b|'use client';|\/\/|type TFn = |const (trT|t|tr): TFn = )/.test(l) && l.trim() !== '')
  .map((l) => l.replace(/\s+\/\/.*$/, ''))
  .join('\n');

describe('web and app twins', () => {
  const all = pairs();
  it('finds the twin pairs', () => {
    expect(all.length).toBeGreaterThan(40);
  });
  it.each(all.filter(([a, b]) => !DIFFERENT_ON_PURPOSE[`${a}|${b}`]).map(([a, b]) => [a, b]))('%s equals %s', (a, b) => {
    expect(body(b)).toBe(body(a));
  });
  it('the allow list names only pairs that exist', () => {
    const keys = new Set(all.map(([a, b]) => `${a}|${b}`));
    for (const k of Object.keys(DIFFERENT_ON_PURPOSE)) expect(keys.has(k)).toBe(true);
  });
});
