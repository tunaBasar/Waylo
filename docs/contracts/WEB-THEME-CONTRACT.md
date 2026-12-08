# Web theme contract: the mobile identity on the web (D54)

Status: written 2026-12-03. The web (frontend/) takes the mobile app's two themes: Anadolu Editoryal (light) and Gece
Ekspresi (dark). Source of truth for values: `mobile/src/theme/theme.ts` (colours, type, radius) and
`mobile/src/theme/fonts.ts`; rules: `mobile/REDESIGN-CONTRACT.md` sections 1-3; visual reference:
`~/.jcode/scratch/day/design/plan.md` and `v2/*.png`. UI workers load the `/frontend-design` skill first.

## 1. Tokens (frontend/src/app/globals.css)

- Keep every existing CSS variable name (`--primary`, `--surface-container-low`, `--on-surface-variant`, ...): the
  Tailwind classes in the pages use them, so a value swap restyles the whole site without class churn.
- Light values go in `:root`, dark values in `@media (prefers-color-scheme: dark) { :root { ... } }`, plus
  `color-scheme: light dark`. The site follows the system setting, as the mobile app does (`useColorScheme`).
- Mapping from theme.ts: primary/onPrimary/primaryContainer/onPrimaryContainer, secondary..., tertiary..., error...
  map one to one; `background` and `surface` -> `--background`, `--surface`, `--surface-bright`; `surfaceLowest` ->
  `--surface-container-lowest`; `surfaceLow` -> `--surface-container-low`; `surfaceContainer` -> `--surface-container`;
  `surfaceHigh` -> `--surface-container-high`; `--surface-container-highest` and `--surface-dim` one step darker
  (light) or lighter (dark) than surfaceHigh; `onSurface`, `onSurfaceVariant`, `outline`, `outlineVariant` one to one.
  Derive `--inverse-*`, `--surface-tint` and the `*-fixed*` variables from the same palette (no blue left anywhere).
- New tokens registered in `@theme inline` the same way as the others: `--success`, `--on-success`,
  `--success-container`, `--on-success-container`, `--warning`, `--on-warning`, `--warning-container`,
  `--on-warning-container` (values from theme.ts). Where a page uses `secondary` or `tertiary` to mean "paid,
  confirmed, included, available" switch it to the success tokens; "pending, attention" to the warning tokens.

## 2. Type

- Faces with `next/font/google`, exposed as CSS variables: display Crimson Pro 600; body the same face as mobile
  (Carlito 400/700; if next/font has no Carlito, Lato 400/700, its parent face); numbers Source Code Pro 500/600.
  Inter goes.
- `@theme inline`: `--font-sans` (body), `--font-display`, `--font-mono`. Base layer: body uses sans; h1, h2, h3 use the
  display face, sentence case, tight leading.
- Money, dates, times, durations, flight numbers, PNRs and seat numbers use `font-mono tabular-nums` (one small
  utility class is fine). Labels, buttons and running text never use mono. Apply it in the shared places: result
  cards (hotel, flight, bus, car), price summaries, cart and checkout totals, order rows, FareStrip, the planner legs.
- Scale from theme.ts `type`; keep a 16 px body.

## 3. Shape, surface, interaction

- Radius from the light theme in theme.ts (sm 6, md 12, lg 16, xl 20) through `@theme` radius variables; one layout for
  both themes.
- Cards: `surface-container-lowest` with a 1 px `outline-variant` hairline, little or no shadow. Page background is the
  paper colour (light) or obsidian (dark).
- Focus: a visible 2 px primary outline with offset on every interactive element. Primary actions at least 44 px high.
- Status is never shown by colour alone (icon or text with it). Text contrast AA in both themes; check primary on
  paper, on-primary on primary and amber primary on obsidian.

## 4. Sweep

- No hex colour, `rgb(...)` or Tailwind palette class (`bg-white`, `text-gray-*`, `bg-blue-*`, `bg-black/..`, ...) left
  in `frontend/src` outside globals.css, except inside photos and third-party logos. Inline SVG fills use
  `currentColor` or tokens.
- Header, nav and footer of the customer, partner and admin layouts: Waylo wordmark in the display face, active nav
  item marked by more than colour (underline or weight), hairline separators.
- Every page must stay readable in dark: no white panels on obsidian, no dark text on dark surfaces.
- This lane changes the system, not page layouts. Screens are redesigned in their own lanes (UX-FIXES and
  PARTNER-ONBOARDING contracts).

## 5. Done

Typecheck, lint and the web unit suite green (run by the architect), a production build, and a light and dark
screenshot tour of home, hotels, a hotel page, flights, bus, cars, cart, orders, profile, partner and admin with no
unreadable text and no leftover blue.
