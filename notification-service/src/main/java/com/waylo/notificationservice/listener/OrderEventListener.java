package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.client.CrmServiceClient;
import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.domain.ProcessedEvent;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.OrderEvent;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import com.waylo.notificationservice.service.NotificationService;
import com.waylo.notificationservice.service.RecipientLanguage;
import com.waylo.notificationservice.text.MailText;
import com.waylo.notificationservice.text.CountWords;
import com.waylo.notificationservice.text.ReadyText;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.UUID;

/**
 * order-events (package-booking-service) -> customer e-mails, see NOTIFICATION-CONTRACT.md.
 * ORDER_PAID -> confirmation, ORDER_CANCELLED of a paid order -> refund info. Other types are ignored.
 * Texts never contain voucher codes or QR payloads (bearer credentials).
 * DECISIONS-3112 9.3: every text is in the recipient's language ({@link MailText}); the builders without a MailText
 * parameter give the Turkish text, unchanged.
 */
@Component
public class OrderEventListener {

    private static final Logger log = LoggerFactory.getLogger(OrderEventListener.class);
    private static final String GROUP = "notification-service";

    private final ProcessedEventRepository processedEventRepository;
    private final CrmServiceClient crmServiceClient;
    private final NotificationService notificationService;
    private final String appBaseUrl;
    private final com.waylo.notificationservice.client.AuthOrganizationClient organizationClient;
    private final RecipientLanguage languages;

    /** D149: arrival facts of the hotels in a paid order; null in tests. */
    private final com.waylo.notificationservice.client.HotelArrivalClient hotelArrivals;

    /** Fails soft per hotel: a hotel that cannot be read prints no arrival lines (never a guess). */
    java.util.Map<UUID, com.waylo.notificationservice.client.HotelArrivalClient.Facts> arrivalFacts(OrderEvent e) {
        java.util.Map<UUID, com.waylo.notificationservice.client.HotelArrivalClient.Facts> out = new java.util.HashMap<>();
        if (hotelArrivals == null || e.getItems() == null) return out;
        for (OrderEvent.Item i : e.getItems()) {
            if (!"HOTEL".equals(i.vertical()) || i.hotelId() == null || out.containsKey(i.hotelId())) continue;
            try {
                var r = hotelArrivals.arrivalFacts(i.hotelId());
                if (r != null && r.data() != null) out.put(i.hotelId(), r.data());
            } catch (RuntimeException ex) {
                log.warn("Arrival facts unavailable for hotel {}: {}", i.hotelId(), ex.getMessage());
            }
        }
        return out;
    }

    public OrderEventListener(ProcessedEventRepository processedEventRepository,
                              CrmServiceClient crmServiceClient,
                              NotificationService notificationService,
                              com.waylo.notificationservice.client.AuthOrganizationClient organizationClient,
                              @Value("${waylo.mail.app-base-url:http://localhost:3000}") String appBaseUrl,
                              RecipientLanguage languages,
                              com.waylo.notificationservice.client.HotelArrivalClient hotelArrivals) {
        this.hotelArrivals = hotelArrivals;
        this.organizationClient = organizationClient;
        this.appBaseUrl = appBaseUrl;
        this.processedEventRepository = processedEventRepository;
        this.crmServiceClient = crmServiceClient;
        this.notificationService = notificationService;
        this.languages = languages;
    }

    static String cancelSubject(OrderEvent e) {
        return cancelSubject(e, MailText.TR);
    }

    /**
     * Subject of a paid order's cancellation mail. Cancelled by the carrier or company (a cancel reason is set): named by
     * the cancelled items' vertical, FLIGHT "Uçuşunuz", BUS "Seferiniz"; anything else "Siparişiniz".
     */
    static String cancelSubject(OrderEvent e, MailText t) {
        String item = itemCancelSubject(e, t);
        if (item != null) return item;
        if (e.getCancelReason() != null && e.getItems() != null && !e.getItems().isEmpty()) {
            if (e.getItems().stream().allMatch(i -> "FLIGHT".equals(i.vertical()))) return t.t("Uçuşunuz iptal edildi");
            if (e.getItems().stream().allMatch(i -> "BUS".equals(i.vertical()))) return t.t("Seferiniz iptal edildi");
            if (e.getItems().stream().allMatch(i -> "TOUR".equals(i.vertical()))) return t.t("Turunuz iptal edildi");
        }
        return t.t("Siparişiniz iptal edildi");
    }

    static String itemCancelSubject(OrderEvent e) {
        return itemCancelSubject(e, MailText.TR);
    }

    /**
     * D105: one hotel, car, bus or flight item was cancelled by the customer while the order stays active: the mail names the item.
     * Null for a whole-order cancel (keeps "Siparişiniz iptal edildi"), carrier cancels (itemCancel is false there) and when the
     * event does not hold exactly one item.
     */
    static String itemCancelSubject(OrderEvent e, MailText t) {
        if (!e.isItemCancel() || e.getItems() == null || e.getItems().size() != 1) return null;
        return switch (String.valueOf(e.getItems().get(0).vertical())) {
            case "HOTEL" -> t.t("Otel rezervasyonunuz iptal edildi");
            case "CAR" -> t.t("Araç rezervasyonunuz iptal edildi");
            case "BUS" -> t.t("Biletiniz iptal edildi");
            case "FLIGHT" -> t.t("Uçuş biletiniz iptal edildi");
            case "TOUR" -> t.t("Tur rezervasyonunuz iptal edildi");
            default -> null;
        };
    }

    /** DECISIONS-3112-CONTRACT 7.1: optional, so the listener keeps its one constructor and tests need no client. */
    private OrderInvoiceMail invoiceMail;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void setInvoiceMail(OrderInvoiceMail invoiceMail) { this.invoiceMail = invoiceMail; }

    private String invoiceText(OrderEvent e, MailText t) {
        if (invoiceMail == null || processedEventRepository.existsByEventIdAndConsumerGroup(e.getEventId(), GROUP)) return "";
        return invoiceMail.text(e.getOrderId(), t);
    }

    @KafkaListener(topics = "order-events", groupId = GROUP, containerFactory = "kafkaListenerContainerFactory")
    public void handleOrderEvent(ConsumerRecord<String, Object> record, Acknowledgment ack) {
        try {
            if (record.value() instanceof OrderEvent e) {
                if ("ORDER_PAID".equals(e.getEventType())) {
                    handle(e, t -> new String[]{t.t("Siparişiniz onaylandı"), confirmationBody(e, appBaseUrl, sellerNames(e), arrivalFacts(e), t) + invoiceText(e, t)});
                } else if ("ORDER_CANCELLED".equals(e.getEventType()) && e.isPaid()) {
                    handle(e, t -> new String[]{cancelSubject(e, t), refundBody(e, t) + nextStepsMail(e, t, appBaseUrl), withNextStep(refundPush(e, t), e, t)});
                } else if ("FLIGHT_TICKETED".equals(e.getEventType())) {
                    handle(e, t -> new String[]{t.t("Biletiniz kesildi"), ticketedBody(e, t)});
                } else if ("FLIGHT_TICKETING_FAILED".equals(e.getEventType())) {
                    handle(e, t -> new String[]{t.t("Biletiniz kesilemedi"), ticketFailedBody(e, t)});
                } else if (e.getEventType() != null && e.getEventType().startsWith("SPLIT_")) {
                    handleSplit(e);
                } else if ("ORDER_DOCUMENT_ACCOUNTING".equals(e.getEventType())) {
                    handleAccounting(e);
                }
            }
        } catch (RuntimeException ex) {
            // Propagate to the DefaultErrorHandler (retry, then <topic>.DLT). No ack here.
            log.error("Order event islenirken hata: {}", ex.getMessage(), ex);
            throw ex;
        }
        ack.acknowledge();
    }

    /**
     * PERSONA-FIXES 6.4: names of the non-flight sellers for the "Satıcı" line. Skipped for an already processed event; a failed
     * lookup leaves the line out (fails soft, the confirmation is never held back).
     */
    private java.util.Map<UUID, String> sellerNames(OrderEvent e) {
        java.util.Map<UUID, String> out = new java.util.HashMap<>();
        if (e.getItems() == null || organizationClient == null
                || processedEventRepository.existsByEventIdAndConsumerGroup(e.getEventId(), GROUP)) return out;
        for (OrderEvent.Item i : e.getItems()) {
            UUID org = i.supplierOrganizationId();
            if (org == null || "FLIGHT".equals(i.vertical()) || out.containsKey(org)) continue;
            try {
                var d = organizationClient.organization(org);
                out.put(org, d == null ? null : d.name());
            } catch (RuntimeException ex) {
                log.warn("Seller name lookup failed for organizationId={}: {}", org, ex.getMessage());
                out.put(org, null);
            }
        }
        return out;
    }

    /** text: the language of the customer to {subject, body}. */
    private void handle(OrderEvent e, java.util.function.Function<MailText, String[]> text) {
        if (processedEventRepository.existsByEventIdAndConsumerGroup(e.getEventId(), GROUP)) return;
        MailText t = RecipientLanguage.of(languages, e.getCustomerId());
        String[] st = text.apply(t);
        String subject = st[0];
        String body = st[1];
        String recipient = lookupEmail(e.getCustomerId());
        if (recipient != null) {
            notificationService.send(new NotificationRequest(e.getCustomerId(), e.getOrderId(),
                    NotificationType.EMAIL, recipient, subject, body, t.stored()));
        }
        // PUSH row is always recorded (SUPPRESSED when push is disabled or the user has no device), short text only
        String push = st.length > 2 && st[2] != null ? st[2] : body.split("\n", 2)[0];
        notificationService.send(new NotificationRequest(e.getCustomerId(), e.getOrderId(),
                NotificationType.PUSH, e.getCustomerId().toString(), subject, push, t.stored()));
        processedEventRepository.save(new ProcessedEvent(e.getEventId(), GROUP));
    }

    /**
     * COMPANY-CUSTOMERS-CONTRACT 3.4 "Muhasebeye gönder": the paid order's document to the stored accounting address only
     * (package-booking checks owner, payment and the 5 a day limit). Mail only, no push; the text is fixed, no free text.
     */
    private void handleAccounting(OrderEvent e) {
        String to = e.getRecipientEmail();
        if (to == null || to.isBlank() || processedEventRepository.existsByEventIdAndConsumerGroup(e.getEventId(), GROUP)) return;
        MailText t = RecipientLanguage.of(languages, e.getCustomerId());
        String body = t.t("Bu e-posta, Waylo müşterisinin isteğiyle kayıtlı muhasebe adresine gönderildi. Belge bilgilendirme amaçlıdır, fatura yerine geçmez. Faturayı hizmeti satan firma keser.")
                + AccountingMailLines.costCode(e, t)
                + "\n\n" + confirmationBody(e, null, sellerNames(e), arrivalFacts(e), t) + invoiceText(e, t);
        notificationService.send(new NotificationRequest(e.getCustomerId(), e.getOrderId(), NotificationType.EMAIL, to.trim(),
                t.t("Waylo sipariş belgesi"), body, t.stored()));
        processedEventRepository.save(new ProcessedEvent(e.getEventId(), GROUP));
    }

    /** One notification set (e-mail + push/in-app) per recipient; dedupe per event and recipient, each in his language. */
    private void handleSplit(OrderEvent e) {
        if (SplitTexts.build(e, appBaseUrl) == null) return;
        java.util.List<UUID> recipients = e.getRecipientIds() != null && !e.getRecipientIds().isEmpty()
                ? e.getRecipientIds()
                : java.util.List.of(e.getRecipientId() != null ? e.getRecipientId() : e.getCustomerId());
        boolean single = recipients.size() == 1 && (e.getRecipientIds() == null || e.getRecipientIds().isEmpty());
        for (UUID rid : recipients) {
            if (rid == null) continue;
            String key = single ? e.getEventId() : UUID.nameUUIDFromBytes((e.getEventId() + ":" + rid).getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
            if (processedEventRepository.existsByEventIdAndConsumerGroup(key, GROUP)) continue;
            MailText t = RecipientLanguage.of(languages, rid);
            String[] text = SplitTexts.build(e, appBaseUrl, t);
            String email = lookupEmail(rid);
            if (email != null) {
                notificationService.send(new NotificationRequest(rid, e.getOrderId(), NotificationType.EMAIL, email, text[0], text[1], t.stored()));
            }
            notificationService.send(new NotificationRequest(rid, e.getOrderId(), NotificationType.PUSH, rid.toString(), text[0], text[1].split("\n", 2)[0], t.stored()));
            processedEventRepository.save(new ProcessedEvent(key, GROUP));
        }
    }

    private static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");

    /** Turkish money format "5.280,00 TL". */
    static String money(BigDecimal v, String currency) {
        return MailText.TR.money(v, currency);
    }

    static String refundDoneText(BigDecimal v, String currency) {
        return refundDoneText(v, currency, MailText.TR);
    }

    /**
     * PERSONA-FIXES 9.4: the one refund sentence of screen, mail and help, "₺5.800,00 iade edildi. Tutarın kartınıza
     * yansıması bankanıza göre birkaç iş günü sürebilir." (English as in the web's en.json).
     */
    static String refundDoneText(BigDecimal v, String currency, MailText t) {
        return t.t("{amount} iade edildi. Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir.",
                "amount", t.lira(v, currency));
    }

    /**
     * y5 (Okan): what we know of the refund's way and what he can do, no invented day: "İade bankanıza gönderildi
     * (01.01.2027 12:10). Kartınıza yansıması bankanıza bağlıdır; bir hafta içinde görünmezse ..." Same text on the order page.
     */
    static String refundSentText(java.time.Instant at, MailText t) {
        String when = at == null ? "" : " (" + t.dateTime().format(at.atZone(java.time.ZoneId.of("Europe/Istanbul"))) + ")";
        return t.t("İade bankanıza gönderildi{when}. Kartınıza yansıması bankanıza bağlıdır; bir hafta içinde görünmezse Waylo hesabınızda Destek sayfasından sipariş numaranızla bize yazın.", "when", when);
    }

    /** i3: passengers of the largest bus item (its passenger list, else the seats of ", koltuk 1, 2"); 0 without a bus item. */
    static int busParty(java.util.List<OrderEvent.Item> items) {
        int max = 0;
        if (items == null) return 0;
        for (OrderEvent.Item i : items) {
            if (!"BUS".equals(i.vertical())) continue;
            int n = i.passengers() != null && !i.passengers().isEmpty() ? i.passengers().size() : 0;
            if (n == 0 && i.description() != null) {
                java.util.regex.Matcher m = java.util.regex.Pattern.compile(", koltuk ([0-9A-Za-z]+(?:, [0-9A-Za-z]+)*)$").matcher(i.description());
                if (m.find()) n = m.group(1).split(", ").length;
            }
            max = Math.max(max, n);
        }
        return max;
    }

    static String seatRefusedText(BigDecimal seatRefund) {
        return seatRefusedText(seatRefund, MailText.TR);
    }

    /**
     * DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3 (was SEAT-MAP-CONTRACT.md 6.3): the line of a ticket whose extra services
     * (seats or bags) the airline refused; null when none was refused. Amount as "₺450,00".
     */
    static String seatRefusedText(BigDecimal seatRefund, MailText t) {
        if (seatRefund == null || seatRefund.signum() <= 0) return null;
        return t.t("Seçtiğiniz ek hizmetler (koltuk veya bagaj) havayolu tarafından onaylanmadı. Ücreti ({amount}) kartınıza iade edildi.",
                "amount", t.lira(seatRefund, "TRY"));
    }

    /** Instants (trailing Z/offset) are shown in Europe/Istanbul, local date-times as is, dates as dd.MM.yyyy. Unknown text is returned unchanged. */
    private static boolean descriptionHasDate(String description, String startsAt) {
        String w = when(startsAt);
        return description != null && w != null && description.contains(w);
    }

    /**
     * PERSONA-FIXES 12.5: an Instant serialized as a number (Jackson timestamps): epoch seconds with a fraction
     * ("1798775945.069197000") or epoch milliseconds (13 digits). Null for any other text.
     */
    static java.time.Instant numericInstant(String s) {
        String t = s.trim();
        if (!t.matches("\\d{9,13}(\\.\\d{1,9})?")) return null;
        int dot = t.indexOf('.');
        if (dot < 0 && t.length() >= 12) return java.time.Instant.ofEpochMilli(Long.parseLong(t));
        long seconds = Long.parseLong(dot < 0 ? t : t.substring(0, dot));
        long nanos = dot < 0 ? 0 : Long.parseLong((t.substring(dot + 1) + "000000000").substring(0, 9));
        return java.time.Instant.ofEpochSecond(seconds, nanos);
    }

    static String until(String s) {
        return until(s, MailText.TR);
    }

    /** "01.01.2027 06:59 saatine kadar" (Istanbul time) for a deadline; the plain text when it cannot be read. */
    static String until(String s, MailText t) {
        String w = when(s, t);
        if (w == null) return null;
        return w.matches("\\d{2}[./]\\d{2}[./]\\d{4} \\d{2}:\\d{2}") ? t.t("{time} saatine kadar", "time", w) : w;
    }

    /**
     * A tour's return is the last day of the program, not a time (the hold stores its end of day as 23:59): the mail
     * shows the date only. Anything that is not 'yyyy-MM-ddT...' stays as it is.
     */
    static String returnDay(String endsAt) {
        return endsAt != null && endsAt.matches("\\d{4}-\\d{2}-\\d{2}T.*") && !endsAt.matches(".*(Z|[+-]\\d{2}:\\d{2})$") ? endsAt.substring(0, 10) : endsAt;
    }

    static String when(String s) {
        return when(s, MailText.TR);
    }

    static String when(String s, MailText t) {
        if (s == null) return null;
        try {
            java.time.Instant numeric = numericInstant(s);
            if (numeric != null) return numeric.atZone(ISTANBUL).format(t.dateTime());
            if (s.length() == 10) return LocalDate.parse(s).format(t.date());
            if (s.endsWith("Z") || s.matches(".*[+-]\\d{2}:\\d{2}$")) {
                return java.time.OffsetDateTime.parse(s).atZoneSameInstant(ISTANBUL).format(t.dateTime());
            }
            return LocalDateTime.parse(s).format(t.dateTime());
        } catch (RuntimeException ex) {
            return s;
        }
    }

    static String taxText(java.util.List<OrderEvent.TaxLine> lines, String currency) {
        return taxText(lines, currency, MailText.TR);
    }

    /** "KDV 1.000,00 TL, Konaklama vergisi 100,00 TL"; empty without lines (TAX-ADMIN-CONTRACT.md section 4). */
    static String taxText(java.util.List<OrderEvent.TaxLine> lines, String currency, MailText t) {
        if (lines == null || lines.isEmpty()) return "";
        StringBuilder sb = new StringBuilder();
        for (OrderEvent.TaxLine l : lines) {
            if (l == null || l.amount() == null) continue;
            if (sb.length() > 0) sb.append(", ");
            String label = "KONAKLAMA_VERGISI".equals(l.type()) ? t.t("Konaklama vergisi") : "KDV".equals(l.type()) ? t.t("KDV") : l.type();
            sb.append(label).append(" ").append(t.money(l.amount(), currency));
        }
        return sb.toString();
    }

    static String confirmationBody(OrderEvent e, String appBaseUrl) {
        return confirmationBody(e, appBaseUrl, java.util.Map.of(), MailText.TR);
    }

    static String passengerLine(OrderEvent.Item i) {
        return passengerLine(i, MailText.TR);
    }

    /** PERSONA-FIXES 6.4: one passenger line (name and seat), "Yolcu" or "Misafir" for a hotel; null without passengers. */
    static String passengerLine(OrderEvent.Item i, MailText t) {
        if (i.passengers() == null || i.passengers().isEmpty()) return null;
        StringBuilder sb = new StringBuilder();
        for (OrderEvent.Passenger p : i.passengers()) {
            if (p == null || p.name() == null || p.name().isBlank()) continue;
            if (sb.length() > 0) sb.append(", ");
            sb.append(p.name().trim());
            boolean seat = p.seat() != null && !p.seat().isBlank();
            boolean guardian = p.guardian() != null && !p.guardian().isBlank();
            if (seat || guardian) {
                sb.append(" (");
                if (seat) sb.append(t.t("koltuk {seat}", "seat", p.seat().trim()));
                if (seat && guardian) sb.append(", ");
                // DECISIONS-3112 3.1: a minor travels with a guardian, the ticket mail names them
                if (guardian) sb.append(t.t("veli {name}", "name", p.guardian().trim()));
                sb.append(")");
            }
        }
        if (sb.length() == 0) return null;
        return "HOTEL".equals(i.vertical()) ? t.t("Misafir: {names}", "names", sb)
                : "TOUR".equals(i.vertical()) ? t.t("Katılımcı: {names}", "names", sb) : t.t("Yolcu: {names}", "names", sb);
    }

    static String confirmationBody(OrderEvent e, String appBaseUrl, java.util.Map<UUID, String> sellers) {
        return confirmationBody(e, appBaseUrl, sellers, MailText.TR);
    }

    /**
     * sellers: supplier organization id to its name (looked up by the listener, may miss ids). Lines per item as on the order
     * page (PERSONA-FIXES 6.4): passengers or guest, booking code, cancellation condition and the seller or provider.
     * Item descriptions and cancellation rules come from the order as written there (Turkish free text).
     */
    static String confirmationBody(OrderEvent e, String appBaseUrl, java.util.Map<UUID, String> sellers, MailText t) {
        return confirmationBody(e, appBaseUrl, sellers, java.util.Map.of(), t);
    }

    /** arrivals: hotel id to the hotel's arrival facts (D149, looked up by the listener, may miss ids). */
    static String confirmationBody(OrderEvent e, String appBaseUrl, java.util.Map<UUID, String> sellers,
                                   java.util.Map<UUID, com.waylo.notificationservice.client.HotelArrivalClient.Facts> arrivals, MailText t) {
        StringBuilder sb = new StringBuilder(t.t("Siparişiniz onaylandı. Sipariş no: {orderId}", "orderId", com.waylo.notificationservice.text.OrderCode.of(e.getOrderId()))).append("\n");
        if (e.getItems() != null) {
            for (OrderEvent.Item i : e.getItems()) {
                sb.append("- ").append(CountWords.of(i.description(), t));
                if (i.startsAt() != null && !descriptionHasDate(i.description(), i.startsAt())) { // skip when the description already has the date
                    sb.append(" (").append(when(i.startsAt(), t));
                    if (i.endsAt() != null) sb.append(" - ").append(when(i.endsAt(), t));
                    sb.append(")");
                }
                sb.append(": ").append(t.money(i.amount(), e.getCurrency())).append("\n");
                String taxes = taxText(i.taxLines(), e.getCurrency(), t);
                if (!taxes.isEmpty()) sb.append("  ").append(t.t("Vergiler dahil: {taxes}", "taxes", taxes)).append("\n");
                String people = passengerLine(i, t);
                if (people != null) sb.append("  ").append(people).append("\n");
                sb.append(SpecialRequestMailLines.of(i, t)).append(SpecialRequestMailLines.flight(i, t));
                if ("TOUR".equals(i.vertical())) {
                    // contract 9.3: departure, return and meeting place in the reader's language (the place as the agency wrote it)
                    if (i.startsAt() != null) sb.append("  ").append(t.t("Hareket: {when}", "when", when(i.startsAt(), t))).append("\n");
                    if (i.endsAt() != null) sb.append("  ").append(t.t("Dönüş: {when}", "when", when(returnDay(i.endsAt()), t))).append("\n");
                    if (i.meetingPoint() != null && !i.meetingPoint().isBlank()) {
                        sb.append("  ").append(t.t("Buluşma noktası: {place}", "place", i.meetingPoint().trim())).append("\n");
                    }
                }
                if ("HOTEL".equals(i.vertical()) && i.hotelId() != null && arrivals.containsKey(i.hotelId())) {
                    // D149: the hotel's own arrival facts, or the one "not stated" sentence; only when the hotel could be read
                    for (String line : com.waylo.notificationservice.text.ArrivalLines.of(arrivals.get(i.hotelId()), t)) sb.append("  ").append(line).append("\n");
                }
                if ("BUS".equals(i.vertical()) && i.pnr() != null && !i.pnr().isBlank()) {
                    sb.append("  ").append(t.t("Bilet kodu (PNR): {pnr}", "pnr", i.pnr().trim())).append("\n");
                }
                if (i.cancelRuleText() != null && !i.cancelRuleText().isBlank()) {
                    sb.append("  ").append(t.t("İptal koşulu: {rule}", "rule", ReadyText.of(i.cancelRuleText(), t))).append("\n");
                }
                String seller = sellers == null || i.supplierOrganizationId() == null ? null : sellers.get(i.supplierOrganizationId());
                if (!"FLIGHT".equals(i.vertical()) && seller != null && !seller.isBlank()) {
                    // a bus company is the carrier on the e-ticket (Waylo sells as agent), hotels and car rentals sell themselves
                    sb.append("  ").append("BUS".equals(i.vertical()) ? t.t("Taşıyıcı: {name}", "name", seller.trim())
                            : t.t("Satıcı: {name}", "name", "HOTEL".equals(i.vertical())
                                    ? com.waylo.notificationservice.text.SellerName.of(com.waylo.notificationservice.text.SellerName.hotelOf(i.description()), seller, t)
                                    : seller.trim())).append("\n");
                }
                if ("FLIGHT".equals(i.vertical())) {
                    // FLIGHT-AGENT-CONTRACT.md 2: Waylo sells as the airline's agent, the airline carries
                    // DECISIONS-3112 6.5: one sentence, no selling organization name until a real company is entered
                    sb.append("  ").append(t.t("Bu uçuşu {name} gerçekleştirir, Waylo satışa aracılık eder.", "name", i.airline() == null || i.airline().isBlank() ? t.t("Havayolu") : i.airline().trim())).append("\n");
                    if (i.serviceFee() != null && i.serviceFee().signum() > 0) {
                        sb.append("  ").append(t.t("Hizmet bedeli: {amount} (müşteri iptalinde iade edilmez)", "amount", t.money(i.serviceFee(), e.getCurrency()))).append("\n");
                    }
                    if (Boolean.TRUE.equals(i.ticketingPending())) {
                        sb.append("  ").append(t.t("Biletiniz kesiliyor, kesilince ayrıca e-posta göndereceğiz.")).append("\n");
                    }
                    if (i.pnr() != null && !i.pnr().isBlank()) sb.append("  ").append(t.t("Rezervasyon kodu (PNR): {pnr}", "pnr", i.pnr().trim())).append("\n");
                    String eTicket = eTicketLine(i.ticketNumbers(), Boolean.TRUE.equals(i.testMode()), t);
                    if (eTicket != null) sb.append("  ").append(eTicket).append("\n");
                    if (Boolean.TRUE.equals(i.testMode())) sb.append("  ").append(t.t("Test modu: gerçek bilet kesilmez")).append("\n");
                    String seatLine = seatRefusedText(i.seatRefundAmount(), t);
                    if (seatLine != null) sb.append("  ").append(seatLine).append("\n");
                }
            }
        }
        sb.append(t.t("Toplam: {amount}", "amount", t.money(e.getTotalAmount(), e.getCurrency()))).append("\n");
        boolean qr = false, eTicket = false;
        if (e.getItems() != null) {
            for (OrderEvent.Item i : e.getItems()) {
                // a DUFFEL ticket (e-ticket, no QR): testMode is set (TRUE or FALSE) only for DUFFEL items; INTERNAL flights send null
                boolean duffel = "FLIGHT".equals(i.vertical()) && (i.testMode() != null
                        || Boolean.TRUE.equals(i.ticketingPending()) || (i.ticketNumbers() != null && !i.ticketNumbers().isEmpty()));
                if (duffel) eTicket = true; else qr = true;
            }
        }
        if (e.getItems() == null || e.getItems().isEmpty()) qr = true;
        if (qr) sb.append(t.t("QR kodunuz Seyahatlerim sayfasında."));
        // i3: one code for a bus party of several passengers, scanned once at boarding
        int party = busParty(e.getItems());
        if (qr && party > 1) sb.append(" ").append(t.t("Bu kod {count} yolcunun tamamı içindir, binişte bir kez okutulur.", "count", String.valueOf(party)));
        if (qr && eTicket) sb.append("\n");
        if (eTicket) sb.append(t.t("E-biletiniz ve rezervasyon kodunuz Seyahatlerim sayfasında."));
        String base = appBaseUrl == null ? "" : appBaseUrl.trim();
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        if (!base.isEmpty() && e.getOrderId() != null) {
            // DECISIONS-3112 6.3: the order's own pre-information form and distance sales contract (durable copy)
            sb.append("\n").append(t.t("Ön bilgilendirme formu ve mesafeli satış sözleşmesi: {link}", "link",
                    base + "/orders/" + e.getOrderId() + "/sozlesme"));
        }
        if (!base.isEmpty()) sb.append("\n").append(t.t("Siparişinizi görün: {link}", "link", base + "/orders"));
        return sb.toString();
    }

    /**
     * "E-bilet no: ..." line; null when there is nothing to show. Live run 31.12 (web and app since 018619f1): only real
     * 13 digit e-ticket numbers are shown, a Duffel test order says TEST instead of "1, 2".
     */
    static String eTicketLine(java.util.List<String> numbers, boolean testMode, MailText t) {
        java.util.List<String> real = realTicketNumbers(numbers);
        if (!real.isEmpty()) return t.t("E-bilet no: {numbers}", "numbers", String.join(", ", real));
        return testMode ? t.t("E-bilet no: {numbers}", "numbers", "TEST") : null;
    }

    /** The 13 digit numbers (spaces and dashes ignored), in order, without repeats. Twin of the web's lib/ticket-numbers.ts. */
    static java.util.List<String> realTicketNumbers(java.util.List<String> numbers) {
        java.util.List<String> out = new java.util.ArrayList<>();
        if (numbers == null) return out;
        for (String raw : numbers) {
            String n = raw == null ? "" : raw.replaceAll("[\\s-]", "");
            if (n.matches("\\d{13}") && !out.contains(n)) out.add(n);
        }
        return out;
    }

    static String ticketedBody(OrderEvent e) {
        return ticketedBody(e, MailText.TR);
    }

    /** FLIGHT_TICKETED: the late "Biletiniz kesildi" mail of a DUFFEL ticket (fox 08.12). */
    static String ticketedBody(OrderEvent e, MailText t) {
        StringBuilder sb = new StringBuilder(t.t("Biletiniz kesildi. Sipariş no: {orderId}", "orderId", com.waylo.notificationservice.text.OrderCode.of(e.getOrderId()))).append("\n");
        if (e.getPnr() != null && !e.getPnr().isBlank()) sb.append(t.t("PNR: {pnr}", "pnr", e.getPnr().trim())).append("\n");
        String eTicket = eTicketLine(e.getTicketNumbers(), e.isTestMode(), t);
        if (eTicket != null) sb.append(eTicket).append("\n");
        if (e.getFlightSegments() != null) {
            for (OrderEvent.Segment s : e.getFlightSegments()) {
                sb.append("- ").append(s.flightNumber() == null ? t.t("Uçuş") : s.flightNumber());
                if (s.departureAirport() != null && s.arrivalAirport() != null) {
                    sb.append(" ").append(s.departureAirport()).append(" - ").append(s.arrivalAirport());
                }
                if (s.departureTime() != null) {
                    sb.append(", ").append(when(s.departureTime(), t));
                    if (s.arrivalTime() != null) sb.append(" - ").append(when(s.arrivalTime(), t));
                }
                sb.append("\n");
            }
        }
        sb.append(t.t("Bu uçuşu {name} gerçekleştirir. Bileti havayolu düzenler, Waylo satışa aracılık eder.", "name", e.getAirline() == null || e.getAirline().isBlank() ? t.t("Havayolu") : e.getAirline().trim()));
        String seatLine = seatRefusedText(e.getSeatRefundAmount(), t);
        if (seatLine != null) sb.append("\n").append(seatLine);
        if (e.isTestMode()) sb.append("\n").append(t.t("Test modu: gerçek bilet kesilmez"));
        return sb.toString();
    }

    static String ticketFailedBody(OrderEvent e) {
        return ticketFailedBody(e, MailText.TR);
    }

    /** FLIGHT_TICKETING_FAILED: reason, refund incl. service fee, card timing (fox 08.12). */
    static String ticketFailedBody(OrderEvent e, MailText t) {
        StringBuilder sb = new StringBuilder(t.t("Biletiniz kesilemedi. Sipariş no: {orderId}", "orderId", com.waylo.notificationservice.text.OrderCode.of(e.getOrderId()))).append("\n");
        if (e.getCancelReason() != null && !e.getCancelReason().isBlank()) sb.append(ReadyText.of(e.getCancelReason(), t)).append("\n");
        sb.append(t.t("İade tutarı (hizmet bedeli dahil): {amount}", "amount", t.money(e.getRefundAmount(), e.getCurrency()))).append("\n");
        sb.append(t.t("Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir."));
        if (e.isTestMode()) sb.append("\n").append(t.t("Test modu: gerçek bilet kesilmez"));
        return sb.toString();
    }

    static String refundBody(OrderEvent e) {
        return refundBody(e, MailText.TR);
    }

    /** What was cancelled: one "- name, date" line per item of a whole-order cancel, before the refund sentence. */
    static String cancelledItemLines(OrderEvent e, MailText t) {
        if (e.getItems() == null || e.getItems().isEmpty()) return "";
        StringBuilder sb = new StringBuilder();
        for (OrderEvent.Item i : e.getItems()) {
            if (i.description() != null && !i.description().isBlank()) sb.append("- ").append(CountWords.of(i.description(), t)).append("\n");
        }
        return sb.toString();
    }

    /** i3: the short notification of a cancel names the refund amount too (it was only in the mail). */
    static String refundPush(OrderEvent e, MailText t) {
        String first = refundBody(e, t).split("\n", 2)[0];
        boolean refunded = e.getRefundAmount() != null && e.getRefundAmount().signum() > 0;
        String withAmount = first;
        if (refunded) {
            String amount = t.lira(e.getRefundAmount(), e.getCurrency());
            withAmount = first.contains(amount) ? first : first + " " + t.t("{amount} iade edildi.", "amount", amount);
        }
        // D139: the bell keeps the company's reason ("Firmanın açıklaması: ..."), it was only in the mail's second line
        String tail = carrierReasonTail(e, t);
        return tail.isEmpty() || withAmount.contains(tail) ? withAmount : withAmount + " " + tail;
    }

    /**
     * COMPANY-CANCEL-HELP-CONTRACT (D139): the one sentence of what the customer can do after a seller's or Waylo's cancel, by
     * the cancelled items' vertical; null for his own cancel and for events without items.
     */
    static String nextStep(OrderEvent e, MailText t) {
        if (!"SELLER".equals(e.getCancelledBy()) && !"WAYLO".equals(e.getCancelledBy())) return null;
        if (e.getItems() == null || e.getItems().isEmpty()) return null;
        return switch (String.valueOf(e.getItems().get(0).vertical())) {
            case "BUS" -> t.t("Aynı güzergâhta başka sefer bulabilirsiniz.");
            case "FLIGHT" -> t.t("Aynı güzergâhta başka uçuş bulabilirsiniz.");
            case "HOTEL" -> t.t("Aynı şehirde, aynı tarihlerde başka otel bulabilirsiniz.");
            case "CAR" -> t.t("Aynı şehirde, aynı tarihlerde başka araç bulabilirsiniz.");
            case "TOUR" -> t.t("Aynı şehirde başka tur bulabilirsiniz.");
            default -> null;
        };
    }

    /** D139: the bell text ends with the next step (short words). */
    public static String withNextStep(String push, OrderEvent e, MailText t) {
        String next = nextStep(e, t);
        return next == null ? push : push + " " + next;
    }

    /** D139: the mail's "Şimdi ne yapabilirsiniz?" block, empty for the customer's own cancel. */
    public static String nextStepsMail(OrderEvent e, MailText t, String appBaseUrl) {
        String next = nextStep(e, t);
        if (next == null) return "";
        StringBuilder sb = new StringBuilder("\n\n").append(t.t("Şimdi ne yapabilirsiniz?")).append("\n- ").append(next);
        if (e.isOrderActive()) {
            sb.append("\n- ").append(t.t("Siparişinizdeki diğer hizmetler geçerli. Gerekmiyorsa sipariş sayfasından iptal edebilirsiniz."));
        }
        String base = appBaseUrl == null ? "" : appBaseUrl.replaceAll("/+$", "");
        if (!base.isEmpty()) sb.append("\n").append(t.t("Siparişinizi görün: {link}", "link", base + "/orders"));
        return sb.toString();
    }

    /** Lines after the first of a seller's cancel text (the first line is the mail's first line), joined; else "". */
    static String carrierReasonTail(OrderEvent e, MailText t) {
        if (e.isItemCancel() || e.getCancelReason() == null || e.getCancelReason().isBlank()) return "";
        String text = t.english() ? ReadyText.of(e.getCancelReason(), t) : e.getCancelReason();
        String[] lines = text.strip().split("\n");
        return String.join(" ", java.util.Arrays.copyOfRange(lines, 1, lines.length)).strip();
    }

    static String refundBody(OrderEvent e, MailText t) {
        boolean refunded = e.getRefundAmount() != null && e.getRefundAmount().signum() > 0;
        // BUS-COMPLIANCE section 5.4: the bus company cancelled the trip, the first line names it (push text too)
        String itemSubject = itemCancelSubject(e, t);
        String reason = e.getCancelReason() != null && !e.getCancelReason().isBlank() ? ReadyText.of(e.getCancelReason(), t) : null;
        String head = itemSubject != null
                ? itemSubject + ". " + t.t("Sipariş no: {orderId}", "orderId", com.waylo.notificationservice.text.OrderCode.of(e.getOrderId())) + "\n" + CountWords.of(e.getItems().get(0).description(), t) + "\n"
                + t.t("Siparişinizdeki diğer hizmetler geçerli.") + "\n"
                + (reason != null ? reason + "\n" : "")
                : e.getCancelReason() != null && !e.getCancelReason().isBlank()
                ? (t.english() ? reason : e.getCancelReason()) + "\n" + t.t("Sipariş no: {orderId}", "orderId", com.waylo.notificationservice.text.OrderCode.of(e.getOrderId())) + "\n"
                : t.t("Siparişiniz iptal edildi. Sipariş no: {orderId}", "orderId", com.waylo.notificationservice.text.OrderCode.of(e.getOrderId())) + "\n" + cancelledItemLines(e, t);
        // section 5.2: a late bus cancellation gives an open ticket instead of money
        String openTicket = e.getOpenTicketCode() == null ? ""
                : "\n" + (e.getOpenTicketAmount() != null
                        ? t.t("Açık bilet kodunuz: {code} ({amount}). 6 ay içinde Waylo'da tüm otobüs firmalarının biletlerinde kullanabilirsiniz.",
                                "code", e.getOpenTicketCode(), "amount", t.money(e.getOpenTicketAmount(), e.getCurrency()))
                        : t.t("Açık bilet kodunuz: {code}. 6 ay içinde Waylo'da tüm otobüs firmalarının biletlerinde kullanabilirsiniz.",
                                "code", e.getOpenTicketCode()));
        return head
                + (refunded ? java.util.Objects.requireNonNullElse(SplitRefundTexts.ownerLine(e, t), refundDoneText(e.getRefundAmount(), e.getCurrency(), t))
                        : e.getOpenTicketCode() != null ? t.t("Para iadesi yapılmaz.") : t.t("İptal koşulu gereği iade yapılmaz."))
                + (refunded ? "\n" + refundSentText(e.getOccurredAt(), t) : "")
                + openTicket;
    }

    private String lookupEmail(UUID customerId) {
        try {
            CrmServiceClient.CustomerLookupResponse r = crmServiceClient.getById(customerId);
            if (r == null || !r.success() || r.data() == null || r.data().email() == null) {
                log.warn("Customer lookup returned no email for customerId={}, skipping notification", customerId);
                return null;
            }
            return r.data().email();
        } catch (Exception ex) {
            log.warn("Customer lookup failed for customerId={}: {}, skipping notification", customerId, ex.getMessage());
            return null;
        }
    }
}
