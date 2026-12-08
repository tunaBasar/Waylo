# Waylo

## Proje hakkında

Waylo, otel öncelikli kurulan bir seyahat pazaryeridir. Oteller doğrudan katılır ve tesislerini B2B partner web panelinden yönetir. Son kullanıcılar yayınlanmış otelleri arar, rezerve eder, öder ve değerlendirir (tüketici mobil uygulaması otel web + backend'den sonra gelecek). Uçuş ve araç kiralama gelecekteki dikeylerdir. Ortak çekirdek (kimlik, kuruluş/üyelik, sipariş, ödeme, bildirim, audit) dikeyden bağımsız kalır.

**Kullanıcılar**
- Otel işletmeleri: ORGANIZATION_OWNER, HOTEL_OWNER, HOTEL_MANAGER, HOTEL_STAFF (kuruluş/otel kapsamlı)
- Platform ekibi: PLATFORM_ADMIN, PLATFORM_SUPPORT
- Son kullanıcı (CUSTOMER). Aynı kimlik hem müşteri hem partner üyesi olabilir.

**Ana akışlar**
1. Partner: kuruluş başvurusu → admin onayı → otel taslağı → içerik → oda tipleri/rate planlar → günlük stok/fiyat → yayın talebi → admin yayını
2. Müşteri: yayınlanmış otel arama → müsaitlik → teklif (quote) → çok gecelik atomik hold → sipariş → ödeme → onay → konaklama → doğrulanmış yorum
3. İptal/iade: politika snapshot'ı ve stok iadesi

**Dokümanlar:** [ARCHITECTURE.md](docs/ARCHITECTURE.md) (mevcut teknik yapı, servisler ve portlar), [PRODUCT-ARCHITECTURE.md](docs/PRODUCT-ARCHITECTURE.md) (hedef tasarım), [WAYLO-MVP-ROADMAP.md](docs/WAYLO-MVP-ROADMAP.md) (fazlı yol haritası), [API-DOCS.md](docs/API-DOCS.md), [auth-service/ORGANIZATION-DOMAIN.md](auth-service/ORGANIZATION-DOMAIN.md).

## Features

The customer app (mobile and web) and the partner panel include the following features. Each one is described in its contract, linked below.

- **Place typeahead and all Turkish airports.** Every place field (hotel city, bus terminal, airport, car branch) is a debounced suggestion list. Typing "An" and tapping "Ankara" selects the city. Matching ignores case, Turkish letters and diacritics, and every Turkish civil airport with scheduled passenger service is searchable by name, city or IATA code. Contract: [SEARCH-DISCOVERY-CONTRACT.md](docs/contracts/SEARCH-DISCOVERY-CONTRACT.md).
- **Hotel discovery and price calendar.** The app opens with a city choice and lists hotels that have a free room in the coming days, with photo, stars, score and the lowest nightly price. Results are paged and sortable by price, rating or stars. A month calendar on the hotel shows the price of each bookable night, and the user picks check-in and check-out on it before the exact offers load. Contract: [SEARCH-DISCOVERY-CONTRACT.md](docs/contracts/SEARCH-DISCOVERY-CONTRACT.md).
- **Guided trip planner (mobile and web).** The planner asks for the holiday city, the hotel, the dates and the way of travel (flight, bus, rental car or own transport). Flight and bus searches are pre-filled from the stay dates, and a car step follows. Everything goes into the normal cart and one payment. Contract: [TRIP-PLANNER-CONTRACT.md](docs/contracts/TRIP-PLANNER-CONTRACT.md).
- **Driving licence approval gate.** A car can only be rented after the customer uploads a driving licence and an admin approves it. The order is blocked server side with clear codes for missing, pending, rejected or expired licences, wrong class, and licence age or driver age rules. Contract: [DRIVER-LICENCE-CONTRACT.md](docs/contracts/DRIVER-LICENCE-CONTRACT.md).
- **U-ETDS passenger identity.** Each bus passenger has a T.C. kimlik number (checked with the official checksum) or a passport with nationality. Duplicates in one booking are rejected. The partner manifest shows the full value and can be exported as a U-ETDS CSV, while customers only see masked values. Contract: [PASSENGER-IDENTITY-CONTRACT.md](docs/contracts/PASSENGER-IDENTITY-CONTRACT.md).
- **Split bill with friends and consent codes.** Customers add friends by e-mail. An order can be split equally between friends and the owner, with a 24 hour deadline. A friend pays their own share, or another participant pays it after the friend gives a one time consent code. When every share is paid the order is confirmed and every participant receives the vouchers. If the deadline passes first, the order is cancelled and every paid share is refunded. Contract: [SPLIT-BILL-CONTRACT.md](docs/contracts/SPLIT-BILL-CONTRACT.md).
- **Favourite hotels.** Customers can mark hotels with a heart on result cards and on the hotel page, and see them in a "Favorilerim" list. Each customer can keep up to 200 favourites. Contract: [SEARCH-DISCOVERY-CONTRACT.md](docs/contracts/SEARCH-DISCOVERY-CONTRACT.md), section 8.
- **Licensed demo photos with credits.** Demo hotel photos come from Wikimedia Commons, with CC0 or public domain files first and CC BY or CC BY-SA files as the fallback. Each file keeps its author, licence and source page in [scripts/demo-media/hotels/CREDITS.md](scripts/demo-media/hotels/CREDITS.md), and the credit is also stored on each media record.
- **Budget filter in the planner.** Step one offers a nightly budget (none, up to 1.500, 3.000 or 5.000 TL). Discovery then lists only hotels whose cheapest bookable night fits the budget, and the page totals count after the filter. Contract: [SEARCH-DISCOVERY-CONTRACT.md](docs/contracts/SEARCH-DISCOVERY-CONTRACT.md) section 9.
- **Low-fare date strips for flights and buses.** Above the flight and bus results, and above every leg of the planner's transport step, seven day chips show the cheapest fare of each day. The strip uses the same offer rules as the list, so it never shows a price the list cannot sell. Only a unique cheapest day is marked "En ucuz". Tapping a chip searches that day. Contract: sections 10 and 11.
- **Recent searches and recently viewed hotels.** The hotel, flight, car and bus forms show the last five searches, and the hotels tab (mobile) and home page (web) show the hotels viewed last. Both lists stay on the device, drop past dates and are cleared on logout. Contract: sections 12 and 13.
- **Shareable searches and hotels.** On the web the hotel and bus searches live in the URL, so refresh, back, shared links and the login return keep the results. A hotel can be shared through the system share sheet on mobile or the Web Share API (with a copy-link fallback) on the web. Contract: section 14 and [CUSTOMER-EXTRAS-CONTRACT.md](docs/contracts/CUSTOMER-EXTRAS-CONTRACT.md).
- **Less typing at checkout.** The first passenger's name comes from the account (never the identity number), and countries are shown in Turkish. Contract: CUSTOMER-EXTRAS-CONTRACT.md sections 3 and 4.

## Tek komutla başlatma

Gereksinimler: Docker Engine ve Docker Compose v2 veya üstü. Yerel Java, Gradle veya Node.js kurulumu gerekmez.

Proje kökünde:

```bash
docker compose up -d --build
```

Proje kökündeki `.env` dosyasında `POSTGRES_PASSWORD` ve `PGADMIN_PASSWORD` değişkenleri tanımlı olmalıdır; aksi halde Compose başlatmayı reddeder.

### Servisler arası kimlik (X-Service-Token)

Her servis kendi Ed25519 anahtarıyla imzalı kısa ömürlü bir token (JWT, `iss`=çağıran, `aud`=hedef, `exp`<=60 sn, `jti`) gönderir; alıcı servis imzayı çağıranın açık anahtarıyla, `aud` alanını ve `/internal/**` route grubu başına izinli çağıran listesini (`waylo.service-auth.routes`, her servisin `application.yml` dosyasında) doğrular. Ortak kod: `service-auth-common` modülü. Token tek kullanımlıktır: kabul edilen `(iss, jti)` süresi dolana kadar hatırlanır ve aynı token ikinci kez gelirse 401 döner (bellek içi, servis örneği başına).

İlk kurulumda (ve yeni servis eklendiğinde) anahtarları üretin; anahtarlar `.env` dosyasına yazılır (gitignore'da), ekrana basılmaz, mevcut anahtarlar korunur:

```bash
python3 scripts/gen-service-keys.py            # eksik anahtarları üret
python3 scripts/gen-service-keys.py --rotate payment-service   # bir servisin anahtarını yenile
```

Servisler arası çağrılar yalnızca imzalı `X-Service-Token` ile kabul edilir. Eski paylaşımlı `INTERNAL_API_TOKEN` / `X-Internal-Token` kaldırıldı ve `WAYLO_SERVICE_AUTH_MODE` artık yoktur. Anahtar yoksa servisler arası çağrılar reddedilir. Doğrulama: `python3 scripts/test-service-auth.py`.

Bu komut backend kaynaklarını Java 21 ile derler, frontend için `npm ci` ve production build çalıştırır, ardından altyapı ve uygulama servislerini başlatır. İlk derleme internet bağlantısı gerektirir ve sonraki derlemelerden daha uzun sürer.

Başlatmanın tamamlanması için `docker compose up -d --build --wait --wait-timeout 240` kullanılabilir. İlk açılışta Eureka kayıtlarının gateway'e ulaşması kısa süre alabilir, bu sırada API geçici olarak 503 dönebilir.

- Uygulama: http://localhost:3000
- API gateway: http://localhost:8080
- Uçuş servisine doğrudan erişim: http://localhost:18081 (container içinde 8081). Gerekirse `.env` içinde `FLIGHT_SERVICE_PORT` ile değiştirilebilir.
- Servis durumları: `docker compose ps`
- Loglar: `docker compose logs -f frontend api-gateway auth-service notification-service`

Frontend şu an tarayıcıdan `localhost:8080` adresine bağlanır. Bu kurulum yerel geliştirme içindir, uzaktan erişim/production deployment için API adresi ve güvenlik ayarları ayrıca yapılandırılmalıdır.

## İlk platform ADMIN (bootstrap)

`.env` içinde `WAYLO_BOOTSTRAP_ADMIN_EMAIL` tanımlıysa (PASSWORD olmadan) auth-service açılışında, sistemde hiç ADMIN yoksa bu e-postaya sahip mevcut ve e-postası doğrulanmış kullanıcı bir kez ADMIN yapılır ve denetim satırı loglanır. ADMIN zaten varsa hiçbir şey yapmaz. Kullanıcı önce normal kayıt olup e-postasını doğrulamalıdır. (EMAIL + PASSWORD birlikte verilirse dev/seed modu: kullanıcı yoksa oluşturulur.)

## Demo verisi (kayan pencere)

`python3 scripts/seed-demo.py [--dry-run] [--only hotels|flights|cars] [--hide-others]` idempotenttir, istediğiniz kadar (örn. her gün) çalıştırın: yalnızca eksikleri ekler.

- `--dry-run`: neyin oluşturulacağını yazar, hiçbir şey yazmaz. `--only`: tek bölüm çalıştırır.
- Oteller: özel bir demo partner kullanıcısı (`SEED_HOTEL_PARTNER_EMAIL`, varsayılan `seed-otel@waylo.test`) `Waylo Demo Hotels` organizasyonunun sahibidir ve tüm otel yazımlarını yapar, admin yalnızca organizasyonu ve yayın talebini onaylar (admin kendi organizasyonunu inceleyemez). `SEED_HOTEL_PARTNER_PASSWORD` `.env` içinde yoksa üretilip `.env` sonuna eklenir (ekrana yazılmaz). Stok ve fiyat BUGÜNden (Europe/Istanbul) `SEED_HOTEL_DAYS` (60) gün, her doluluk (1..maks. kişi) için.
- Uçuşlar: yarın 00:00'dan `SEED_FLIGHT_DAYS` (30) gün, ayrıca bugünün en az 3 saat sonrasındaki seferleri; günlük her hat için uçuş + koltuk. Satıcı organizasyon yeniden oluşturulmaz: `.env` içindeki `FLIGHT_SELLER_ORGANIZATION_ID` ya da `Waylo Ucus Satis` adlı mevcut organizasyon kullanılır (yoksa önce `scripts/test-flight-order.py`). FLIGHT komisyon oranı (`SEED_FLIGHT_COMMISSION`, varsayılan 0.08) yoksa eklenir. Konteyner yeniden başlatılmaz.
- Araçlar: `scripts/seed-car-partner.py` çağrılır; `SEED_CAR_PARTNER_PASSWORD` yoksa üretilip `.env` içine yazılır.
- `--hide-others` (isteğe bağlı): demo olmayan yayındaki oteller SUSPENDED yapılır (silinmez). `E2E`, `PubProj`, `Media`, `Cancel test` ile başlayanlar, son 2 saatte oluşanlar ve organizasyonsuz (legacy) oteller atlanır, sayılar yazılır.
- Admin bilgisi: `.env` içindeki `WAYLO_BOOTSTRAP_ADMIN_EMAIL/PASSWORD` veya `SEED_ADMIN_EMAIL/PASSWORD`.

## SMTP

Proje kökünde, Git tarafından dışlanan `.env` dosyasını oluşturun (`.env.example` örnektir):

```dotenv
MAIL_USERNAME=your-address@gmail.com
MAIL_PASSWORD=your-app-password-without-spaces
```

SMTP şifresi veya kaynak kod değiştiğinde tekrar `docker compose up -d --build` çalıştırın. `docker compose start` mevcut container yapılandırmasını değiştirmez.

## Production secrets

Production runs with the overlay: `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d`. It removes every dev default, so compose fails fast when a variable is missing, and sets `SPRING_PROFILES_ACTIVE=prod`, which turns on `ProductionSecretsGuard` (observability-common). The guard refuses to start a service whose secret is a known dev default, blank, or shorter than 32 chars (JWT, HMAC and key secrets).

Required: `POSTGRES_PASSWORD`, `PGADMIN_PASSWORD`, `JWT_SECRET`, `VOUCHER_SECRET`, `CONFIG_PASSWORD`, `EUREKA_PASSWORD`, `MAIL_PASSWORD`, `WAYLO_PAYOUT_IBAN_KEY`, and every `WAYLO_SERVICE_PRIVATE_KEY_*` / `WAYLO_SERVICE_KEYS_*` pair (`python3 scripts/gen-service-keys.py`).

Generate values with `openssl rand -base64 48` (`openssl rand -base64 32` for `WAYLO_PAYOUT_IBAN_KEY`). **`WAYLO_PAYOUT_IBAN_KEY` must never change after first use**, stored IBANs become unreadable. Static check, starts nothing: `scripts/check-prod-config.sh`.

## Durdurma ve yeniden başlatma

```bash
docker compose stop
docker compose start
```

Durdurma veritabanı verilerini silmez. Verileri korumak için volume silen komutları kullanmayın. Mevcut hesaplar veritabanında kalır, aynı e-posta ile tekrar kayıt yerine giriş yapın.

Backend servisleri Compose üzerinden kökteki ortak `Dockerfile` ile derlenir. `build/libs` altında önceden oluşturulmuş yerel JAR dosyalarına bağımlılık yoktur. Frontend kendi çok aşamalı `frontend/Dockerfile` dosyasını kullanır.
