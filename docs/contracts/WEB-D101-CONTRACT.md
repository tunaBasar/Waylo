# WEB-D101-CONTRACT (D102, 10.12.2026)

The web gets the mobile D101 look. Basis: D54 (user, 30.11: the site uses the same identity as the mobile app) and D101
(09.12, APP-HOME-CONTRACT 5: the app's ticket-app visual system). Since D101 the app is light grey and white with one
orange brand colour and Fira Sans, while the web still has the cream/brick D54 theme with serif headings. The work
goes in phases so each phase can be checked on screenshots before the next one.

## 1. Phase 1: tokens, type, theme choice (no layout change)

1.1 Light tokens in `frontend/src/app/globals.css` take the app's light palette (`mobile/src/theme/theme.ts`), same
role for the same value:
- background and surface `#F4F5F7`; cards (`surface-container-lowest`, `surface-container-low`) `#FFFFFF`;
  `surface-container` `#ECEEF1`, `surface-container-high` `#E1E4E8`, `surface-container-highest` `#D5D9DE`,
  `surface-dim` `#D5D9DE`, `surface-bright` `#FFFFFF`;
- text `on-surface` `#1B1F24`, muted `on-surface-variant` `#5B6470`, `outline` `#7B8490`, `outline-variant` `#E1E4E8`;
- brand: `primary` and `surface-tint` `#C2410C`, `on-primary` `#FFFFFF`, `primary-container` `#FFEDD5`,
  `on-primary-container` `#7C2D12`, `primary-fixed` `#FFEDD5`, `primary-fixed-dim` `#FED7AA`; hover `#A93A0B`,
  pressed `#9A3412` (new tokens if the web has none for them);
- secondary, tertiary, error, success and warning exactly as in the app (add success and warning tokens if missing);
- no other hard-coded colour in components: a grep for `#973319`, `#b84a2e`, `#faf7f2` and the other old cream/brick
  hex values in `frontend/src` finds nothing after the change.

1.2 Dark tokens take the app's dark palette (amber `#F59E0B` primary on navy); surfaces already match, align the
primary, container and success/warning values.

1.3 Theme choice like the app (APP-HOME-CONTRACT 5): light by default. The web follows `prefers-color-scheme` today;
it now follows a stored choice instead. The customer settings page (`(customer)/settings`) gets "Görünüm" with
"Açık" (default), "Koyu" and "Sistem" (radio group, 44 px targets, keyboard and screen-reader friendly); the choice is
kept in localStorage, applied before the first paint (no flash: an inline script in the root layout sets
`data-theme` on `<html>`), and the dark tokens hang on `[data-theme="dark"]`. "Sistem" follows the device. Partner
and admin pages read the same stored choice. A pure helper (resolve stored value + media query -> light/dark) gets
node:test cases.

1.4 Type: Fira Sans (`next/font/google` `Fira_Sans`, subsets `latin` and `latin-ext`, weights 400, 500, 600, 700, 800)
for body and display: body 400, labels 500/600, headings and prices 700, the home hero 800. h1 to h3 no longer use a
serif face; Crimson Pro and Carlito are no longer loaded. Numbers keep the `num` class (tabular figures). Turkish
letters must render in every weight (latin-ext).

1.5 Shape: cards white on `#F4F5F7` with a 1 px `outline-variant` hairline, radius 12 px (inputs 10 px, chips and
pills fully round); shadows only on overlays (menus, dialogs, toasts). Primary buttons: brand fill, white text.

1.6 States: every interactive element keeps a visible hover, `:focus-visible` (2 px brand ring, 2 px offset) and
pressed (`:active`) state; disabled is faded, never only greyed text on grey.

1.7 Contrast stays at WCAG 2.2 AA: body text at least 4.5:1, large text and UI parts at least 3:1 (white on `#C2410C`
and `#C2410C` on white are 5.2:1, `#5B6470` on `#F4F5F7` is 5.5:1).

## 2. Phase 2: customer header and home search (after the phase 1 screenshots)

The customer surface moves from the left sidebar to the ticket-site pattern of the rival web sites (obilet.com,
enuygun.com, ucuzabilet.com): a brand band header with the white Waylo wordmark and the account menu, the product
tabs Tatil · Uçak · Otel · Otobüs · Araç on the home with the search card overlapping the band, field rows like the
app, "Popüler tatil şehirleri" cards. The exact layout is drawn from web screenshots of those sites first (the
scratch `rival_shots.mjs` only has store screenshots). Partner and admin keep their sidebars; only the tokens change
there.

## 3. Out of scope

Texts and flows, backend, the mobile app.

## 4. Done when (phase 1)

tsc and eslint 0 on the changed files, `scripts/check-icon-a11y.py` 0, node:test for the theme helper; screenshots in
light and dark of home, hotels, hotel detail, cart, orders, login, settings, partner dashboard and an admin page; a
computed-style scan finds no serif face and no old cream/brick colour; Playwright 15 and 19 and `walk_trip_web.mjs`
still pass.
