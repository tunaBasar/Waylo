#!/usr/bin/env python3
"""Fetch licensed demo hotel photos from Wikimedia Commons (public API, no key). Python 3 stdlib only.

  python3 scripts/demo-media/fetch_hotel_photos.py [--dry-run] [--search [--limit-per-term N] [--target N]]

Default mode: the hand-picked list curated.json (commonsTitle + category room|suite|lobby|breakfast|pool|sea|cappadocia).
Titles are queried in batches of 20, the license is re-checked, the 1280 px thumbnail is downloaded (1024 px when over
400 KB). --search: old behaviour, plain Commons search (results need manual curation).

Allowed licenses: CC0 / Public Domain first, CC BY 2.0/3.0/4.0 and CC BY-SA 2.0/3.0/4.0 only as fallback.
Only image/jpeg files at least 1200 px wide. Anything NonFree / Fair use / unclear / missing license is rejected.
Downloads the 1600 px thumbnail (1280 or 1024 px when the file would exceed 400 KB) to hotels/<slug>.jpg and writes
hotels/manifest.json (file, commonsTitle, author, license, licenseUrl, sourceUrl, width, height, sha256) and
hotels/CREDITS.md. Idempotent: existing files and manifest entries are kept. One request at a time, polite sleep.
"""
import argparse
import hashlib
import html
import json
import pathlib
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

API = 'https://commons.wikimedia.org/w/api.php'
UA = 'WayloDemoSeed/1.0 (contact: dev@waylo.local)'
OUT = pathlib.Path(__file__).resolve().parent / 'hotels'
MAX_BYTES = 400 * 1024
MIN_WIDTH = 1200
SLEEP = 1.0
# Some Commons "Artist" fields hold a sentence instead of a name. Exact text or a prefix of it -> the clean author.
AUTHOR_OVERRIDES = {
    'This Photo was taken by Wolfgang Moroder': 'Wolfgang Moroder',
}
TERMS = ['hotel room', 'hotel bedroom', 'hotel lobby', 'hotel exterior', 'hotel swimming pool', 'boutique hotel',
         'hotel breakfast', 'Cappadocia cave hotel', 'Istanbul hotel', 'Bodrum hotel', 'Antalya resort',
         'Trabzon hotel', 'Izmir hotel', 'Ankara hotel', 'hotel terrace view', 'hotel restaurant']


def http_get(url, binary=False):
    last = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=60) as r:
                data = r.read()
            time.sleep(SLEEP)
            return data if binary else json.loads(data)
        except (urllib.error.URLError, TimeoutError, ValueError) as e:
            last = e
            time.sleep(3 * (attempt + 1))
    raise RuntimeError(f'istek basarisiz: {url[:120]} ({last})')


def meta(info, key):
    v = (info.get('extmetadata') or {}).get(key) or {}
    return str(v.get('value') or '').strip()


def clean_author(author):
    """Maps a known "Artist" sentence (exact or prefix match) to the author's name, else returns it unchanged."""
    a = (author or '').strip()
    for text, name in AUTHOR_OVERRIDES.items():
        if a == text or a.startswith(text):
            return name
    return a


def plain(text):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', text or ''))).strip()


def classify(info):
    """Returns (rank, license name) or None. rank 0 = CC0/PD, 1 = CC BY, 2 = CC BY-SA."""
    if meta(info, 'NonFree') .lower() in ('true', '1', 'yes'):
        return None
    name = plain(meta(info, 'LicenseShortName'))
    code = plain(meta(info, 'License'))
    terms = plain(meta(info, 'UsageTerms'))
    blob = f'{name} {code} {terms}'.lower()
    if not name or any(w in blob for w in ('nonfree', 'non-free', 'fair use', 'fairuse', 'unknown', 'no restrictions known',
                                            ' nc', '-nc', ' nd', '-nd', 'gfdl', 'copyrighted')):
        return None
    low = name.lower()
    if low in ('cc0', 'cc0 1.0') or low.startswith('cc0') or code.lower() == 'cc0':
        return 0, 'CC0 1.0'
    if low in ('public domain', 'pd') or low.startswith('public domain') or code.lower().startswith('pd'):
        return 0, 'Public domain'
    m = re.fullmatch(r'cc[ -]by(-sa)? (2\.0|3\.0|4\.0)(?: [a-z]{2,3})?', low)
    if m:
        return (2 if m.group(1) else 1), f'CC BY{"-SA" if m.group(1) else ""} {m.group(2)}'
    return None


def slugify(title):
    t = re.sub(r'^File:', '', title)
    t = re.sub(r'\.jpe?g$', '', t, flags=re.I)
    t = unicodedata.normalize('NFKD', t).encode('ascii', 'ignore').decode()
    t = re.sub(r'[^a-zA-Z0-9]+', '-', t).strip('-').lower()
    return (t[:70].strip('-') or 'photo')


def search(term):
    q = {'action': 'query', 'format': 'json', 'generator': 'search', 'gsrsearch': f'{term} filetype:bitmap',
         'gsrnamespace': '6', 'gsrlimit': '50', 'prop': 'imageinfo', 'iiprop': 'url|extmetadata|size|mime',
         'iiurlwidth': '1600'}
    data = http_get(API + '?' + urllib.parse.urlencode(q))
    out = []
    for p in (data.get('query') or {}).get('pages', {}).values():
        info = (p.get('imageinfo') or [None])[0]
        if not info or info.get('mime') != 'image/jpeg' or int(info.get('width') or 0) < MIN_WIDTH:
            continue
        lic = classify(info)
        if not lic or not info.get('thumburl'):
            continue
        author = clean_author(plain(meta(info, 'Artist')))
        if not author:
            continue
        out.append({'title': p['title'], 'rank': lic[0], 'license': lic[1], 'licenseUrl': plain(meta(info, 'LicenseUrl')),
                    'author': author[:200], 'info': info})
    out.sort(key=lambda c: (c['rank'], c['title']))
    return out


def download(info, widths=(1600, 1280, 1024)):
    """Thumbnail at the first width that fits 400 KB. Returns (bytes, width) or None."""
    url = info['thumburl']
    for w in widths:
        u = re.sub(r'/\d+px-', f'/{w}px-', url) if w != widths[0] else url
        try:
            b = http_get(u, binary=True)
        except RuntimeError:
            continue
        if b[:3] == b'\xff\xd8\xff' and len(b) <= MAX_BYTES:
            return b, w
    return None


def write_credits(entries):
    lines = ['# Demo hotel photo credits', '',
             'Source: Wikimedia Commons. Each file keeps its author, license and source page. Generated by '
             '`fetch_hotel_photos.py`, do not edit by hand.', '']
    for cat in sorted({e.get('category') or 'other' for e in entries}):
        lines += ['', f'## {cat}', '']
        for e in (x for x in entries if (x.get('category') or 'other') == cat):
            lines.append(_credit(e))
    (OUT / 'CREDITS.md').write_text('\n'.join(lines) + '\n', encoding='utf-8')


def _credit(e):
    return (f'- `{e["file"]}`: "{e["commonsTitle"]}" by {e["author"]}, {e["license"]}'
            + (f' ({e["licenseUrl"]})' if e.get('licenseUrl') else '') + f', {e["sourceUrl"]}')


def fetch_titles(titles):
    q = {'action': 'query', 'format': 'json', 'titles': '|'.join(titles), 'prop': 'imageinfo',
         'iiprop': 'url|extmetadata|size|mime', 'iiurlwidth': '1280'}
    data = http_get(API + '?' + urllib.parse.urlencode(q))
    norm = {n['from']: n['to'] for n in (data.get('query') or {}).get('normalized', [])}
    pages = {p['title']: p for p in (data.get('query') or {}).get('pages', {}).values()}
    return {t: pages.get(norm.get(t, t)) for t in titles}


def run_curated(args, entries, have):
    cur = json.loads((OUT.parent / 'curated.json').read_text(encoding='utf-8'))
    cats = {c['commonsTitle']: c['category'] for c in cur}
    for e in entries:  # backfill category on older entries
        e.setdefault('category', cats.get(e['commonsTitle'], 'other'))
    todo = [c['commonsTitle'] for c in cur if c['commonsTitle'] not in have]
    print(f'kuratorlu liste: {len(cur)} foto, {len(todo)} indirilecek')
    for i in range(0, len(todo), 20):
        batch = todo[i:i + 20]
        try:
            found = fetch_titles(batch)
        except RuntimeError as err:
            print(f'[!] {err}', file=sys.stderr)
            continue
        for title in batch:
            p = found.get(title)
            info = ((p or {}).get('imageinfo') or [None])[0]
            if not info or info.get('mime') != 'image/jpeg' or not info.get('thumburl'):
                print(f'  [!] atlandi (bulunamadi/jpeg degil): {title}')
                continue
            lic = classify(info)
            author = clean_author(plain(meta(info, 'Artist')))[:200]
            if not lic or not author:
                print(f'  [!] atlandi (lisans/yazar gecersiz): {title}')
                continue
            print(f'  {"[dry] " if args.dry_run else ""}{title} | {lic[1]} | {author[:50]}')
            if args.dry_run:
                continue
            got = download(info, (1280, 1024))
            if not got:
                print('    atlandi (indirilemedi veya 400 KB ustu)')
                continue
            data, w = got
            slug = slugify(title)
            (OUT / f'{slug}.jpg').write_bytes(data)
            ratio = w / float(info['thumbwidth']) if info.get('thumbwidth') else 1.0
            entries.append({'file': f'{slug}.jpg', 'category': cats[title], 'commonsTitle': title, 'author': author,
                            'license': lic[1], 'licenseUrl': plain(meta(info, 'LicenseUrl')),
                            'sourceUrl': info.get('descriptionurl') or '', 'width': w,
                            'height': round(int(info['thumbheight']) * ratio) if info.get('thumbheight') else 0,
                            'sha256': hashlib.sha256(data).hexdigest()})
            have.add(title)


def main():
    ap = argparse.ArgumentParser(description='Fetch licensed demo hotel photos from Wikimedia Commons')
    ap.add_argument('--dry-run', action='store_true', help='list candidates only, download nothing')
    ap.add_argument('--search', action='store_true', help='old behaviour: plain Commons search instead of curated.json')
    ap.add_argument('--limit-per-term', type=int, default=3)
    ap.add_argument('--target', type=int, default=30, help='total number of photos to keep')
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    mf = OUT / 'manifest.json'
    entries = json.loads(mf.read_text(encoding='utf-8')) if mf.exists() else []
    for e in entries:  # older manifests may still hold a Commons sentence as the author
        e['author'] = clean_author(e.get('author'))
    have = {e['commonsTitle'] for e in entries if (OUT / e['file']).exists()}
    entries = [e for e in entries if (OUT / e['file']).exists()]
    for term in (TERMS if args.search else []):
        if len(entries) >= args.target:
            break
        try:
            cands = search(term)
        except RuntimeError as e:
            print(f'[!] {term}: {e}', file=sys.stderr)
            continue
        taken = 0
        print(f'{term}: {len(cands)} uygun aday')
        for c in cands:
            if taken >= args.limit_per_term or len(entries) >= args.target:
                break
            if c['title'] in have:
                taken += 1
                continue
            info = c['info']
            slug = slugify(c['title'])
            print(f'  {"[dry] " if args.dry_run else ""}{c["title"]} | {c["license"]} | {c["author"][:50]}')
            if args.dry_run:
                taken += 1
                continue
            got = download(info)
            if not got:
                print('    atlandi (indirilemedi veya 400 KB ustu)')
                continue
            data, _w = got
            (OUT / f'{slug}.jpg').write_bytes(data)
            ratio = _w / float(info['thumbwidth'] or _w) if info.get('thumbwidth') else 1.0
            entries.append({'file': f'{slug}.jpg', 'commonsTitle': c['title'], 'author': c['author'],
                            'license': c['license'], 'licenseUrl': c['licenseUrl'],
                            'sourceUrl': info.get('descriptionurl') or '',
                            'width': _w, 'height': round(int(info['thumbheight']) * ratio) if info.get('thumbheight') else 0,
                            'sha256': hashlib.sha256(data).hexdigest()})
            have.add(c['title'])
            taken += 1
    if not args.search:
        run_curated(args, entries, have)
    if args.dry_run:
        print('dry-run: dosya yazilmadi')
        return
    entries.sort(key=lambda e: e['file'])
    mf.write_text(json.dumps(entries, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    write_credits(entries)
    print(f'{len(entries)} foto, manifest ve CREDITS.md yazildi: {OUT}')


if __name__ == '__main__':
    main()
