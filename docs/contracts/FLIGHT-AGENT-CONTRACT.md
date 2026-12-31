# FLIGHT-AGENT contract (D81)

User decision 08.12 (K19): "gerçekte nasılsa öyle olsun". Real practice: travel sites sell flights as the airline's
agent; the airline is the carrier and the contracting party for the carriage; since 01.04.2007 Turkish agents earn a
ticketing service fee instead of an airline commission (IATA ticketing service fee model); Enuygun adds a service fee
that depends on the ticket price and does not refund it on a customer cancellation, while hotels, buses and car
rental pay Enuygun a commission. TÜRSAB publishes a yearly advisory service fee tariff.

Today: internal flights are sold by the platform seller organisation "Waylo Uçuş Satış"
(`waylo.flight.seller-organization-id`), the FLIGHT order item carries that organisation, a FLIGHT commission row of
8 % exists for it in the demo seed, airlines are not organisations. D63 gives FLIGHT no vertical default commission.

Rules for the worker: CLAUDE.md Agent working rules; tests written, never run (static checks only through heavy.sh);
edit files only with the edit/write tools; no commit; new Flyway migrations only; one bean constructor per class;
Turkish texts with correct letters.

## 1. Service fee

1.1 Setting (admin, audited, same place as other platform settings): fee per passenger per flight leg, default
49,00 TL, plus an on/off switch. Changing it affects new quotes only.
1.2 Quote and cart show the fee as its own line "Hizmet bedeli (yolcu başına 49,00 TL)" next to the fare; the total
includes it. Mesafeli Sözleşmeler Yönetmeliği md. 19: an extra fee needs explicit consent, so the line is shown
before payment and the payment step states "Hizmet bedeli dahil toplam".
1.3 Money: the fee is captured with the order payment and booked as platform revenue at capture (new ledger account,
for example PLATFORM_SERVICE_FEE); it is never escrowed for a partner and never part of a payout.
1.4 Refunds: a customer cancellation refunds the fare by the flight policy (D67) and never the fee ("Hizmet bedeli
iade edilmez" in the cancel dialog and the policy text); a cancellation by the airline or by Waylo (flight cancelled,
schedule removed, admin cancel) refunds the fee too.
1.5 Commission: no FLIGHT commission is applied to the fare any more (the agent model earns the fee); remove the
demo seed's 8 % FLIGHT row for the seller organisation or set it to 0 so COMMISSION_RATE_MISSING cannot appear, and
keep the payment path working for FLIGHT items without commission.

## 2. Carrier and agent on every flight document

Order card, e-ticket / boarding pass page, confirmation e-mail (changed 31.12 by the legal lane, DECISIONS-3112 6.5):
one sentence "Bu uçuşu {havayolu adı} gerçekleştirir, Waylo satışa aracılık eder." (DUFFEL: "... Bileti havayolu
düzenler, Waylo satışa aracılık eder."); no selling organization name before a real company is entered. Formerly "Satıcı acente:
Waylo Uçuş Satış" with the agent identity line used by BUS-COMPLIANCE §1 when it exists. The flight search result
shows the airline as today.

## 3. Out of scope

Price-dependent fee tiers (later, admin can change the flat fee meanwhile), external (Duffel) flights (fee rules
when that supplier is connected), airline organisations as partners (rejected in K19).

## 4. Done when

Tests: fee line per passenger and leg, on/off, total with fee, capture books the fee to platform revenue and not to
the escrow, customer cancel keeps the fee, airline or admin cancel refunds it, FLIGHT payment works without a
commission row. Web and mobile unit tests for the fee line, the cancel dialog text and the carrier/agent lines.
