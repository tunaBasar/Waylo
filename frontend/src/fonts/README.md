# Web fonts (no network at build time)

`src/app/layout.tsx` loads these files with `next/font/local`. Before 01.01.2027 it used `next/font/google`. That made every
build (image, CI, production) depend on Google answering at that moment, and one build failed when it did not.

| File | Family, weight | Source |
|---|---|---|
| fira-sans-400/500/600/700/800.woff2 | Fira Sans 400 to 800 | google/fonts `ofl/firasans/FiraSans-{Regular,Medium,SemiBold,Bold,ExtraBold}.ttf`, Version 4.203 (Google Fonts v18) |
| source-code-pro-wght.woff2 | Source Code Pro, variable wght, used at 500 and 600 | google/fonts `ofl/sourcecodepro/SourceCodePro[wght].ttf`, Version 1.026 (Google Fonts v32) |

Licence: SIL Open Font License 1.1, see `OFL-FiraSans.txt` and `OFL-SourceCodePro.txt` (copied from the same folders).

Each file holds Google's `latin` and `latin-ext` ranges together, so ₺ (U+20BA), ğ, ş, İ and ı all come from the same file and
never from a fallback. The layout features and the missing hinting are the same as in the files `next/font/google` used to
download: calt, ccmp, dnom, frac, liga, locl, numr, pnum, tnum (prices), kern, mark, mkmk, and no hinting instructions (hinted
files measure up to 2 px wider on Linux Chrome). Every glyph of Google's latin and latin-ext files is included, with the same
advance widths. Checked on 01.01.2027 with fontTools and in Chrome: text widths are equal to the old Google files. The one
exception is a word that mixes the two subsets, such as "Yetişkin": the old split files could not kern across the file
boundary, and one file can, so such a word may be up to 2 px narrower.

How they were made (fontTools 4.61 with brotli):

```sh
F='calt,ccmp,dnom,frac,liga,locl,numr,pnum,tnum,kern,mark,mkmk'
U='U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD,U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF,U+0300,U+0301,U+0303,U+0309,U+0323'
for p in "Regular 400" "Medium 500" "SemiBold 600" "Bold 700" "ExtraBold 800"; do set -- $p
  python3 -m fontTools.subset FiraSans-$1.ttf --unicodes="$U" --layout-features="$F" --no-hinting --flavor=woff2 --output-file=fira-sans-$2.woff2
done
python3 -m fontTools.subset 'SourceCodePro[wght].ttf' --unicodes="$U" --layout-features="$F" --no-hinting --flavor=woff2 --output-file=source-code-pro-wght.woff2
```

The ranges are the union of the `unicode-range` values Google's css2 API returns for the two subsets. The last five combining
marks are in Google's served files even though their ranges do not list them.

## Icon font (HIZ 01.01.2027)

`material-symbols-subset.woff2` holds only the Material Symbols names that `src/` uses (list: `material-symbols-used.txt`),
pinned to wght 400, GRAD 0, opsz 24 with FILL kept variable: about 45 KB instead of the package's 4 MB file. After using a
new icon name run `node scripts/icons-used.mjs` and `python3 scripts/icon-subset.py` (fontTools with brotli);
`test/icon-font.test.mjs` fails until then. The text fonts are not preloaded (`preload: false` in app/layout.tsx).
