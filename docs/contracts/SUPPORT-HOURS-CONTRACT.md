# SUPPORT-HOURS contract (D83)

User decision 08.12 (K21-A): support stays ticket based, with published hours, a reply target and an FAQ page.
Live chat and a phone line are out of scope (they need staff).

Rules for the worker: CLAUDE.md Agent working rules; tests written, never run (static checks only through heavy.sh);
edit files only with the edit/write tools; no commit; load /frontend-design for the screens; Turkish texts with
correct letters.

## 1. Hours and reply target

One shared definition (web `frontend/src/lib`, mobile `mobile/src/features`): working hours Monday to Friday
09.00-18.00 Europe/Istanbul, reply target 24 working hours. Texts:
- Support page header (web `/support`, mobile support screen): "Destek ekibimiz hafta içi 09.00-18.00 arasında
  çalışır. Taleplerinize en geç 24 iş saati içinde yanıt veririz."
- After a case is created: "Talebiniz alındı (#{no}). {expected reply text}", where the expected text says
  "bugün 18.00'e kadar" / "yarın" / "pazartesi" computed from the creation time; outside hours it adds
  "Şu an mesai dışındayız; talebiniz ilk iş saatinde ele alınacak."
- Admin support queue: a "Gecikti" badge on cases waiting longer than the reply target (working hours only), oldest
  first stays as today.

## 2. FAQ page

Web `/yardim` ("Yardım ve sık sorulan sorular") and a mobile screen, linked from the support page, the profile and
the web footer. Grouped questions with short answers that match the product as built (check the contracts, not
memory): Rezervasyon ve bilet; İptal ve iade (hotel N days, flight 24 h and no cancel after check-in, car 24 h, bus
12 h full refund then 6-month open ticket, refund time); Ödeme (card, split bill with friends); Hesap (6-digit code,
"Beni hatırla", password reset); Puanlar (only after LOYALTY is live, otherwise leave the group out); Destek (hours,
reply target, how to open a case). A search box filters questions as you type (Turkish case-insensitive, ı/i aware).
The content lives in one data file per app so it can be updated without touching layout code.

## 3. Partner e-mail on a new customer message

If it is still missing (STATUS 26.11: "partners get no e-mail for new customer messages yet"): when a customer opens
a case or writes to a partner, the organisation owner (and managers) get an e-mail "Yeni müşteri mesajı" with the
case number and a link to the partner support page. Idempotent like the other listeners.

## 4. Done when

Unit tests: expected-reply text for weekday morning, evening, Friday evening, weekend, holiday-free assumption
documented; FAQ search (Turkish letters); delayed badge rule; partner mail listener (if built).
