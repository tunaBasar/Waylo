# Trip-first flow and touch feedback (D100, architect 09.12.2026)

User feedback 09.12 (phone, Expo Go): Waylo exists to sell several things in one trip, yet the hotel offer screen shows
a grey "Sepete ekle" next to "Rezervasyon yap"; "Sepete ekle" on cars does nothing visible and leads nowhere; buttons
give no pressed feedback, so nobody knows whether a tap registered; the app looks generic ("AI slop"). Design work uses
the `ui-ux-pro-max` skill (`~/.jcode/skills/ui-ux-pro-max`, read `references/pro-rules.md` and run its pre-delivery
checklist) and keeps the two themes of `mobile/REDESIGN-CONTRACT.md` (light Anadolu Editoryal, dark Gece Ekspresi).

## 1. Hotel offer screen (mobile `src/app/quote/[id].tsx`, web `frontend/src/app/(customer)/quotes/[id]/page.tsx`)
- One primary action, full width, in a bottom action bar: **"Ulaşımı seçin"** with the line "Otel sepetinize eklenir".
  It adds the hotel to the cart (no duplicate when it is already there), writes the plan state from the offer (city,
  adults, hotel id/name/city, check-in, check-out) and opens the transport step (`/plan/transport`).
- No "Sepete ekle" button on this screen.
- Under the bar a small text link: **"Yalnız oteli mi istiyorsunuz? Doğrudan rezervasyon yapın"**. It opens a short
  confirmation (bottom sheet on mobile, inline panel on web) with the promo code field and "Rezervasyonu tamamla",
  which runs today's direct order flow. The promo field leaves the main screen (the cart has its own).
- An expired offer keeps today's error and "Yeniden ara" behaviour.

## 2. Guided trip steps (plan screens)
- Every plan screen shows where the traveller is: "Otel · Ulaşım · Araç · Sepet" with the done steps checked.
- Transport: choosing a flight or bus adds it and moves to the car step; "Kendim gideceğim" moves on without adding.
- Car: "Aracı ekle" adds the car and opens the cart; "Araç istemiyorum" opens the cart.
- The cart shows the trip as one list and the total; checkout as today.

## 3. Adding outside the planner (Araç, Uçuş, Otobüs tabs)
- The add button is the primary button of its card or sticky bar (never grey). After a successful add the app opens the
  cart and shows a toast "<ürün> sepete eklendi". A failure (duplicate, cart full) shows the reason in a toast and
  stays on the screen. While the add runs the button shows a spinner and cannot be pressed twice.

## 4. Touch feedback (all Pressables)
- Buttons: pressed state within 100 ms (state layer or darker tone of the button colour, scale 0.98), Android ripple,
  disabled look, loading state with spinner and unchanged width. Cards, list rows, chips and tabs: pressed tone.
- A light haptic on add-to-cart and on step changes where `expo-haptics` is available (no new native module if absent).
- Toasts: one shared component (bottom, above the tab bar, 4 s, optional action, screen reader announcement). Mobile API:
  `src/components/Toast.tsx` exports `ToastProvider` (mounted once in `src/app/_layout.tsx`) and
  `useToast(): { show(message: string, opts?: { actionLabel?: string; onAction?: () => void }): void }`. Web uses its
  existing toast.

## 5. Out of scope here
Backend and API changes, new product features, payment rules. Texts stay in the formal "siz" voice with correct
Turkish letters.
