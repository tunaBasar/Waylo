#!/usr/bin/env python3
"""Icon font subset (HIZ 01.01.2027), see scripts/icons-used.mjs. Needs fontTools with brotli.

Input: node_modules/material-symbols/material-symbols-outlined.woff2 (every icon, variable FILL/wght/GRAD/opsz, 4 MB).
Output: src/fonts/material-symbols-subset.woff2 with only the names of src/fonts/material-symbols-used.txt, pinned to the
axes the site uses (wght 400, GRAD 0, opsz 24), FILL kept variable (filled hearts and stars).
"""
import os
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = os.path.join(ROOT, 'node_modules/material-symbols/material-symbols-outlined.woff2')
OUT = os.path.join(ROOT, 'src/fonts/material-symbols-subset.woff2')
NAMES = os.path.join(ROOT, 'src/fonts/material-symbols-names.txt')
used = {l.strip() for l in open(os.path.join(ROOT, 'src/fonts/material-symbols-used.txt')) if l.strip()}


def ligature_words(f):
    """Every name the font spells as a ligature. index.d.ts of the package lacks many of them (expand_more, business,
    free_breakfast), so scripts/icons-used.mjs reads this list too: a name missing there was left out of the subset
    and rendered as its word (e2e "icons rendered as raw text", 01.01.2027)."""
    rev = {g: chr(c) for c, g in f.getBestCmap().items()}
    words = set()
    for lookup in f['GSUB'].table.LookupList.Lookup:
        for st in lookup.SubTable:
            if st.LookupType == 7:
                st = st.ExtSubTable
            if getattr(st, 'LookupType', None) != 4:
                continue
            for first, ligs in st.ligatures.items():
                for lig in ligs:
                    w = rev.get(first, '') + ''.join(rev.get(c, '\0') for c in lig.Component)
                    if '\0' not in w:
                        words.add(w)
    return words


font = TTFont(SRC)
with open(NAMES, 'w') as out:
    out.write('\n'.join(sorted(ligature_words(font))) + '\n')
font = instancer.instantiateVariableFont(font, {'wght': 400, 'GRAD': 0, 'opsz': 24})
# materialise the partly instanced font (the subsetter trips over the lazy gvar of the instancer result)
import io
buf = io.BytesIO()
font.flavor = None
font.save(buf)
buf.seek(0)
font = TTFont(buf, lazy=False)

# keep only the ligatures that spell a used name
rev = {g: chr(c) for c, g in font.getBestCmap().items()}
keep_glyphs = set()
for lookup in font['GSUB'].table.LookupList.Lookup:
    for st in lookup.SubTable:
        if st.LookupType == 7:
            st = st.ExtSubTable
        if getattr(st, 'LookupType', None) != 4:
            continue
        for first, ligs in list(st.ligatures.items()):
            kept = []
            for lig in ligs:
                word = rev.get(first, '') + ''.join(rev.get(c, '\0') for c in lig.Component)
                if word in used:
                    kept.append(lig)
                    keep_glyphs.add(lig.LigGlyph)
            if kept:
                st.ligatures[first] = kept
            else:
                del st.ligatures[first]

opts = subset.Options()
opts.flavor = 'woff2'
opts.layout_features = ['*']
opts.notdef_outline = True
opts.name_IDs = ['*']
opts.hinting = False
sub = subset.Subsetter(opts)
chars = set('abcdefghijklmnopqrstuvwxyz0123456789_ ')
sub.populate(unicodes=[ord(c) for c in chars], glyphs=sorted(keep_glyphs))
sub.subset(font)
font.flavor = 'woff2'
font.save(OUT)
print(f'{len(keep_glyphs)} of {len(used)} names, {os.path.getsize(OUT)} bytes')
