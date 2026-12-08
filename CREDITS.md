# Third-party credits

What the Waylo apps show or ship from third parties. Licences below were read from the files in this repository and
from the installed packages (`node_modules/<package>/package.json` and the LICENSE files), not from memory.

## Demo hotel photos

The demo hotels show photos from Wikimedia Commons (37 files in `scripts/demo-media/hotels/`, listed in
`scripts/demo-media/hotels/manifest.json`). Count per licence:

| Licence | Photos |
| --- | --- |
| CC0 1.0 | 4 |
| Public domain | 1 |
| CC BY 2.0 | 4 |
| CC BY 3.0 | 1 |
| CC BY-SA 2.0 | 5 |
| CC BY-SA 3.0 | 2 |
| CC BY-SA 4.0 | 20 |

The per-file list (title, author, licence, source page) is in
[`scripts/demo-media/hotels/CREDITS.md`](scripts/demo-media/hotels/CREDITS.md). The apps show every photo that needs
attribution with a credit line (`Fotoğraf: <author> · <licence> · Wikimedia Commons`) under the photo: in the hotel
photo gallery and under the cover photos of search results, planner cards, favourites and recently viewed hotels.

## Fonts and icons

### Web (`frontend/`)

| Asset | Package | Licence | Source of the licence |
| --- | --- | --- | --- |
| Material Symbols (Outlined) icon font | `material-symbols` 0.48.1 | Apache-2.0 | `package.json` "license" and `LICENSE` |

The web app also loads the Inter font (The Inter Project Authors, SIL Open Font License 1.1) through `next/font/google`,
which downloads the font file from Google Fonts at build time; no copy of the font or its licence file is in the repository.

### Mobile (`mobile/`)

| Asset | Package | Licence | Source of the licence |
| --- | --- | --- | --- |
| Alegreya | `@expo-google-fonts/alegreya` 0.4.2 | OFL-1.1 (font), MIT (package) | `package.json` "license" `MIT AND OFL-1.1`, `LICENSE_FONT`: © 2011 The Alegreya Project Authors |
| Alegreya Sans | `@expo-google-fonts/alegreya-sans` 0.4.2 | OFL-1.1 (font), MIT (package) | `LICENSE_FONT`: © 2013 The Alegreya Sans Project Authors |
| Carlito | `@expo-google-fonts/carlito` 0.4.1 | OFL-1.1 (font), MIT (package) | `LICENSE_FONT`: © 2013 The Carlito Project Authors |
| Crimson Pro | `@expo-google-fonts/crimson-pro` 0.4.2 | OFL-1.1 (font), MIT (package) | `LICENSE_FONT`: © 2018 The Crimson Pro Project Authors |
| Fira Sans | `@expo-google-fonts/fira-sans` 0.4.1 | OFL-1.1 (font), MIT (package) | `LICENSE_FONT`: © 2012-2015 The Mozilla Foundation and Telefonica S.A. |
| Source Code Pro | `@expo-google-fonts/source-code-pro` 0.4.2 | OFL-1.1 (font), MIT (package) | `LICENSE_FONT`: © 2010, 2012 Adobe Systems Incorporated |
| MaterialCommunityIcons icon set (via `@expo/vector-icons`) | `@expo/vector-icons` 15.1.1 | MIT (package) | `package.json` "license" and `LICENSE` |

OFL-1.1 is the SIL Open Font License, Version 1.1. The `@expo/vector-icons` package declares MIT for the package
itself and does not ship a separate licence text for the MaterialCommunityIcons glyph set, so only the package
licence is stated here.

## Other media

The login, register and account pages show one still photo, `frontend/public/images/login-bg.jpg`: a copy of
`scripts/demo-media/hotels/cappadocia-goreme-national-park-and-the-rock-sites-world-heritage-list.jpg` by Feridun F. Alkaya,
CC0 1.0, Wikimedia Commons (see `scripts/demo-media/hotels/CREDITS.md`). The pages print the credit line under the photo.
The old background videos (`frontend/public/videos/travel-1.mp4` to `travel-8.mp4`, local and gitignored, no recorded
licence) are no longer used by any page. The owner decides whether to delete the files.
