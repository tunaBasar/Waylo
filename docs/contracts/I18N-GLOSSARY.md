# I18N-GLOSSARY: fixed English terms for Waylo customer texts (DECISIONS-3112-CONTRACT 9)

Status: binding for frontend/src/locales/en.json and mobile/src/locales/en.json. One Turkish term, one English term.
Partner and admin screens stay Turkish. Legal drafts stay Turkish (9.4).

## Format of the dictionary
- Key: the exact Turkish source text as written in the code, value: the English text. A missing key falls back to Turkish.
- Placeholders `{name}` stay exactly as in the key, same names, same count. The order may change. Tests fail otherwise.
- Plural: an object `{ "one": "{count} night", "other": "{count} nights" }`, chosen by the `count` value.
- Keep HTML tags, `&apos;`, `&quot;`, `·`, `▾`, punctuation at the ends (": ", " ·") and leading or trailing fragments as fragments.
- Names stay: Waylo, Waylo İşletme, city and country proper names only translated where English has its own (İstanbul -> Istanbul,
  Almanya -> Germany), airline and company names, e-Devlet, KVKK, U-ETDS, MERSİS -> MERSIS, TCMB, PNR, QR, Duffel, iyzico.

## Keys and placeholders (binding for web and app, 31.12)
- Placeholder names by meaning: `{count}` for the number that decides singular or plural, otherwise `{amount}`, `{price}`,
  `{date}`, `{time}`, `{duration}`, `{city}`, `{name}`, `{hours}`, `{days}`. No names from code (`{join}`, `{TR}`, `{i}`, `{d}`).
  When wrapping a text, rename the placeholder in the code and the key in the dictionary together.
- Every counted text gets the forms `one` and `other`; both keep the placeholders (`"{count} hour"`, never a literal `1`).
  Without `{count}` the first numeric value decides.
- Fragments glued into a sentence become whole sentences per case ("Teslimden {count} saat ..." and "Kalkıştan {count} saat ...").
- Lib functions take `t: TFn = trT` as last parameter; their Turkish output never changes.
- Seat letters: map and legend use the first letter of `t('Kadın')` and `t('Erkek')`, so K and E become F and M in English.
- Server messages: never shown raw; `errorText(code, t)` from the error map (twin web/app) gives the text.

## Tone
- Plain, friendly British English. Address the user as "you". Short sentences, no exclamation marks except in confirmations.
- Buttons are verbs in sentence case: "Add to cart", "Sign in", "Pay now". Titles in sentence case too, unless the Turkish key is
  Title Case ("Ana Sayfaya Dön" -> "Back to the Home Page").
- Errors say what happened and what to do: "The code is not valid. Request a new code."
- No internal words (intent, payload, enum, null), as in the Turkish rule.

## Dates, numbers, amounts
- Locale en-GB: 31/12/2026, 14:30 (24 h), "Mon 5 Jan". Week starts Monday. Dates come from `locale` of `useT()`, not from the text.
- Numbers en-GB: 2,400.50. Amounts keep the lira first: "₺2,400.50", then "approx. € 65". Never convert a payable amount.
- The payment is always in Turkish lira (TRY). "yaklaşık {amount}" -> "approx. {amount}".
- Times of day: "18.00" in Turkish texts becomes "18:00".

## Terms
| Turkish | English | Note |
|---|---|---|
| sepet | cart | "Sepete ekle" -> "Add to cart" |
| sipariş | order | |
| kalem | item | an order line |
| ürün | product | |
| teklif | offer (flight), quote (hotel quote page) | |
| rezervasyon | booking | |
| seyahat, Seyahatlerim | trip, My trips | |
| hazır paket | ready-made package | "paket" alone -> package |
| tatil planı | holiday plan | |
| depozito | deposit | |
| ön ödeme | prepayment | |
| ödeme | payment | |
| öde | pay | |
| iptal | cancellation, cancel | |
| ücretsiz iptal | free cancellation | |
| iade | refund | goods returned: return |
| kısmi iade | partial refund | |
| hizmet bedeli | service fee | |
| konaklama vergisi | accommodation tax | |
| KDV | VAT | |
| fatura | invoice | |
| fatura bilgileri | billing details | also "fatura bilgisi", "fatura adresi" -> billing address, "fatura e-postası" -> billing email |
| kurumsal fatura / bireysel fatura | company invoice / personal invoice | never "corporate" |
| ön bilgilendirme formu | pre-contract information form | |
| mesafeli satış sözleşmesi | distance sales contract | |
| aydınlatma metni | privacy notice | |
| açık rıza | explicit consent | |
| cayma hakkı | right of withdrawal | |
| kalkış / varış | departure / arrival | |
| aktarmasız / aktarmalı | direct / with stops | |
| sefer | trip (bus), flight (air) | |
| güzergah | route | |
| otogar | bus station | |
| durak | stop | |
| biniş | boarding | |
| koltuk | seat | |
| kabin | cabin | |
| bagaj, kabin bagajı | baggage, cabin bag | |
| yolcu | passenger | |
| yetişkin / çocuk / bebek | adult / child / infant | |
| veli | parent or guardian | bus and tours alike, never "guardian" alone |
| katılımcı (tur) | traveller | |
| refakatçi | companion | |
| misafir | guest | |
| e-bilet | e-ticket | |
| açık bilet | open ticket | "para iadesi yapılmaz" -> no cash refund |
| iade edilebilir (ceza) | refundable (cancellation fee) | |
| emanet, para Waylo'da bekler | held by Waylo | never "escrow" or "held securely": no legal promise |
| firmaya aktarılır | passed to the company | never "released" in customer texts |
| hizmet (siparişteki) | service | "kalem" is never shown; "order item" not in customer texts |
| check-in / check-out | check-in / check-out | hotel giriş/çıkış also |
| giriş tarihi / çıkış tarihi | check-in date / check-out date | |
| gece, gecelik | night, per night | |
| oda | room | |
| tesis | property | |
| otel | hotel | |
| araç kiralama | car rental | "araç" alone -> car |
| alış / teslim | pick-up / return | car; "araç teslim edildi" (handed over at the desk) -> the car has been handed over |
| şube | branch | |
| ehliyet | driving licence | |
| tek yön kiralama | one-way rental | |
| kimlik, T.C. kimlik no | ID, Turkish ID number | |
| pasaport | passport | |
| uyruk | nationality | |
| puan | points | loyalty |
| kupon | coupon | |
| promosyon kodu | promo code | |
| fiyat alarmı | price alert | |
| favori | favourite | |
| bölüşme, hesabı bölüş | split, split the bill | |
| pay | share | |
| arkadaş | friend | |
| destek talebi | support request | |
| doğrulama kodu | verification code | |
| onay kodu | confirmation code | |
| giriş yap / çıkış yap | sign in / sign out | |
| kayıt ol | sign up | |
| hesap | account | |
| ayarlar | settings | |
| işletme | business | |
| acente | agency | |
| firma | company | |
| havayolu | airline | |
| ayırma süresi | hold | "süresi doldu" -> "has expired" |
| müsait | available | |
| dolu | booked (room), taken (seat) | |
| yükleniyor | loading | |
| yeniden dene | try again | |
| vazgeç | cancel | button that closes without action |


## Words not used

Checked by `dictionaryProblems` (list `AVOIDED_WORDS` in `frontend/src/lib/i18n.ts`, twin of `mobile/src/i18n/i18n.ts`), so the twin tests and `scripts/i18n-check.mjs` fail on them. Text inside `{placeholders}` is ignored.

| Not used | Use |
|---|---|
| basket | cart |
| pickup | pick-up |
| luggage | baggage |
| license, licenses | licence ("years licensed" as a verb is fine) |
| driver's licence | driving licence |
| canceled, canceling | cancelled, cancelling |
| e-mail | email |
| pre-information form | pre-contract information form |
| check in (noun: "the check in", "check in date") | check-in |

A key may carry a context note after `||` when one Turkish word has two meanings ("Açık" Light theme, "Açık||talep durumu" open request): Turkish shows the part before `||`. Use it only where `t` defaults to `trT` of i18n.ts or a local `trT` that strips it.

The same check also flags: a Turkish letter or an em dash in an English text (except the names in `KEPT_TURKISH_NAMES`: Waylo İşletme, city names, kuruş, Türkiye), a key with `{count}` whose English is a single string although a counted word follows the number (words that do not change such as "{count} km" are fine), and a key that has different English in the web and the app file.

## Sharing between web and app
Texts that exist on both sides are translated once in the web file. `node scripts/i18n-check.mjs --sync-app` copies them into the
app file; a test checks that a key has the same English in both. Only app texts are translated in the app file:
`node scripts/i18n-check.mjs --app app --list app-only`.
