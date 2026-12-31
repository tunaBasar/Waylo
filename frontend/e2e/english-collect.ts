import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';

// Collector of the English sweep (31-english-sweep.spec.ts, DECISIONS-3112-CONTRACT 9.3): every visible text, aria-label,
// placeholder, title and alt of a page, checked against locales/en.json. Data (hotel, city, tour, person names,
// descriptions) comes from the API, so every string of every JSON response is recorded and taken out before the check.
// Blocks marked lang="tr" (binding legal texts, 9.4) are skipped.

type Entry = string | { one: string; other: string };
export interface Finding { page: string; kind: 'untranslated' | 'turkish'; where: string; text: string }

const TR_LETTER = /[çğıöşüÇĞİÖŞÜ]/;

export function loadDict(file = path.join(__dirname, '../src/locales/en.json')): Record<string, Entry> {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function escape(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/** Key matchers: exact keys and keys with {placeholders} as patterns; only keys whose English differs. */
export function matchers(dict: Record<string, Entry>) {
  const exact = new Set<string>();
  const patterns: { key: string; re: RegExp }[] = [];
  for (const [key, val] of Object.entries(dict)) {
    const en = typeof val === 'string' ? val : val.other;
    if (en === key || key.trim().length < 2) continue;
    if (/\{\w+\}/.test(key)) {
      const body = key.split(/\{\w+\}/).map(escape).join('(.+?)');
      // a pattern made only of placeholders and punctuation says nothing
      if (key.replace(/\{\w+\}/g, '').replace(/[^\p{L}]/gu, '').length < 3) continue;
      patterns.push({ key, re: new RegExp(`^${body}$`, 'su') });
    } else exact.add(key.trim());
  }
  return { exact, patterns };
}

/** Records every string of every JSON API response of the page (data written by businesses and customers). */
export function recordData(page: Page, data: Set<string>) {
  const walk = (v: unknown) => {
    if (typeof v === 'string') { const s = v.trim(); if (s.length >= 2) data.add(s); }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  page.on('response', async r => {
    if (!/\/api\//.test(r.url())) return;
    if (!(r.headers()['content-type'] ?? '').includes('json')) return;
    try { walk(await r.json()); } catch { /* body gone after navigation */ }
  });
}

/** Visible texts and the text attributes of the page right now. */
export async function collect(page: Page): Promise<{ where: string; text: string }[]> {
  return page.evaluate(() => {
    const out: { where: string; text: string }[] = [];
    const visible = (el: Element) => (el as HTMLElement).checkVisibility?.({ checkOpacity: false, checkVisibilityCSS: true }) ?? true;
    const skip = (el: Element) => !!el.closest('script,style,noscript,[aria-hidden="true"].material-symbols-outlined,.material-symbols-outlined,[data-sweep-data],[lang="tr"]');
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      const text = (n.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!el || !text || skip(el) || !visible(el)) continue;
      // the whole sentence of a short inline parent too (texts split by <strong> or {value})
      out.push({ where: el.tagName.toLowerCase(), text });
    }
    for (const el of Array.from(document.querySelectorAll('p,li,label,button,a,h1,h2,h3,h4,span,dt,dd,td,th,option,legend,summary'))) {
      if (skip(el) || !visible(el) || el.children.length === 0 || el.children.length > 6) continue;
      const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (text && text.length < 300) out.push({ where: `${el.tagName.toLowerCase()}*`, text });
    }
    for (const attr of ['aria-label', 'placeholder', 'title', 'alt']) {
      for (const el of Array.from(document.querySelectorAll(`[${attr}]`))) {
        if (el.closest('[data-sweep-data],[lang="tr"]')) continue;
        const text = (el.getAttribute(attr) ?? '').replace(/\s+/g, ' ').trim();
        if (text) out.push({ where: `@${attr}`, text });
      }
    }
    out.push({ where: 'document.title', text: document.title });
    return out;
  });
}

export interface Checker { check: (page: string, items: { where: string; text: string }[]) => Finding[] }

/**
 * (a) a text that is a Turkish key of en.json with a different English value (placeholders as patterns),
 * (b) a text with a Turkish letter once data strings and the allowed words are taken out.
 */
export function checker(dict: Record<string, Entry>, data: Set<string>, allowed: RegExp[]): Checker {
  const { exact, patterns } = matchers(dict);
  return {
    check(pageName, items) {
      const found: Finding[] = [];
      const seen = new Set<string>();
      const dataList = () => [...data].filter(d => d.length >= 2).sort((a, b) => b.length - a.length);
      let list: string[] | null = null;
      for (const { where, text } of items) {
        if (data.has(text)) continue;
        if (allowed.some(re => new RegExp(`^(?:${re.source})$`, re.flags.replace('g', '')).test(text))) continue;
        let kind: Finding['kind'] | null = null;
        if (exact.has(text) || patterns.some(p => p.re.test(text))) kind = 'untranslated';
        else if (TR_LETTER.test(text)) {
          list ??= dataList();
          let rest = text;
          for (const d of list) if (rest.includes(d)) rest = rest.split(d).join(' ');
          for (const re of allowed) rest = rest.replace(new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`), ' ');
          if (TR_LETTER.test(rest)) kind = 'turkish';
        }
        if (!kind) continue;
        const k = `${kind}|${text}`;
        if (seen.has(k)) continue;
        seen.add(k);
        found.push({ page: pageName, kind, where, text });
      }
      return found;
    },
  };
}
