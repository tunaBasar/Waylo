package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.client.CrmServiceClient;
import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.domain.ProcessedEvent;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.OrderEvent;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import com.waylo.notificationservice.service.NotificationService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.UUID;

/**
 * order-events (package-booking-service) -> customer e-mails, see NOTIFICATION-CONTRACT.md.
 * ORDER_PAID -> confirmation, ORDER_CANCELLED of a paid order -> refund info. Other types are ignored.
 * Texts never contain voucher codes or QR payloads (bearer credentials).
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

    public OrderEventListener(ProcessedEventRepository processedEventRepository,
                              CrmServiceClient crmServiceClient,
                              NotificationService notificationService,
                              com.waylo.notificationservice.client.AuthOrganizationClient organizationClient,
                              @Value("${waylo.mail.app-base-url:http://localhost:3000}") String appBaseUrl) {
        this.organizationClient = organizationClient;
        this.appBaseUrl = appBaseUrl;
        this.processedEventRepository = processedEventRepository;
        this.crmServiceClient = crmServiceClient;
        this.notificationService = notificationService;
    }

    /**
     * Subject of a paid order's cancellation mail. Cancelled by the carrier or company (a cancel reason is set): named by
     * the cancelled items' vertical, FLIGHT "Uçuşunuz", BUS "Seferiniz"; anything else "Siparişiniz".
     */
    static String cancelSubject(OrderEvent e) {
        String item = itemCancelSubject(e);
        if (item != null) return item;
        if (e.getCancelReason() != null && e.getItems() != null && !e.getItems().isEmpty()) {
            if (e.getItems().stream().allMatch(i -> "FLIGHT".equals(i.vertical()))) return "Uçuşunuz iptal edildi";
            if (e.getItems().stream().allMatch(i -> "BUS".equals(i.vertical()))) return "Seferiniz iptal edildi";
        }
        return "Siparişiniz iptal edildi";
    }

    /**
     * D105: one hotel, car, bus or flight item was cancelled by the customer while the order stays active: the mail names the item.
     * Null for a whole-order cancel (keeps "Siparişiniz iptal edildi"), carrier cancels (itemCancel is false there) and when the
     * event does not hold exactly one item.
     */
    static String itemCancelSubject(OrderEvent e) {
        if (!e.isItemCancel() || e.getItems() == null || e.getItems().size() != 1) return null;
        return switch (String.valueOf(e.getItems().get(0).vertical())) {
            case "HOTEL" -> "Otel rezervasyonunuz iptal edildi";
            case "CAR" -> "Araç rezervasyonunuz iptal edildi";
            case "BUS" -> "Biletiniz iptal edildi";
            case "FLIGHT" -> "Uçuş biletiniz iptal edildi";
            default -> null;
        };
    }

    /** DECISIONS-3112-CONTRACT 7.1: optional, so the listener keeps its one constructor and tests need no client. */
    private OrderInvoiceMail invoiceMail;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void setInvoiceMail(OrderInvoiceMail invoiceMail) { this.invoiceMail = invoiceMail; }

    private String invoiceText(OrderEvent e) {
        if (invoiceMail == null || processedEventRepository.existsByEventIdAndConsumerGroup(e.getEventId(), GROUP)) return "";
        return invoiceMail.text(e.getOrderId());
    }

    @KafkaListener(topics = "order-events", groupId = GROUP, containerFactory = "kafkaListenerContainerFactory")
    public void handleOrderEvent(ConsumerRecord<String, Object> record, Acknowledgment ack) {
        try {
            if (record.value() instanceof OrderEvent e) {
                if ("ORDER_PAID".equals(e.getEventType())) {
                    handle(e, "Siparişiniz onaylandı", confirmationBody(e, appBaseUrl, sellerNames(e)) + invoiceText(e));
                } else if ("ORDER_CANCELLED".equals(e.getEventType()) && e.isPaid()) {
                    handle(e, cancelSubject(e), refundBody(e));
                } else if ("FLIGHT_TICKETED".equals(e.getEventType())) {
                    handle(e, "Biletiniz kesildi", ticketedBody(e));
                } else if ("FLIGHT_TICKETING_FAILED".equals(e.getEventType())) {
                    handle(e, "Biletiniz kesilemedi", ticketFailedBody(e));
                } else if (e.getEventType() != null && e.getEventType().startsWith("SPLIT_")) {
                    handleSplit(e);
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

    private void handle(OrderEvent e, String subject, String body) {
        if (processedEventRepository.existsByEventIdAndConsumerGroup(e.getEventId(), GROUP)) return;
        String recipient = lookupEmail(e.getCustomerId());
        if (recipient != null) {
            notificationService.send(new NotificationRequest(e.getCustomerId(), e.getOrderId(),
                    NotificationType.EMAIL, recipient, subject, body));
        }
        // PUSH row is always recorded (SUPPRESSED when push is disabled or the user has no device), short text only
        notificationService.send(new NotificationRequest(e.getCustomerId(), e.getOrderId(),
                NotificationType.PUSH, e.getCustomerId().toString(), subject, body.split("\n", 2)[0]));
        processedEventRepository.save(new ProcessedEvent(e.getEventId(), GROUP));
    }

    /** One notification set (e-mail + push/in-app) per recipient; dedupe per event and recipient. */
    private void handleSplit(OrderEvent e) {
        String[] text = SplitTexts.build(e, appBaseUrl);
        if (text == null) return;
        java.util.List<UUID> recipients = e.getRecipientIds() != null && !e.getRecipientIds().isEmpty()
                ? e.getRecipientIds()
                : java.util.List.of(e.getRecipientId() != null ? e.getRecipientId() : e.getCustomerId());
        boolean single = recipients.size() == 1 && (e.getRecipientIds() == null || e.getRecipientIds().isEmpty());
        for (UUID rid : recipients) {
            if (rid == null) continue;
            String key = single ? e.getEventId() : UUID.nameUUIDFromBytes((e.getEventId() + ":" + rid).getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
            if (processedEventRepository.existsByEventIdAndConsumerGroup(key, GROUP)) continue;
            String email = lookupEmail(rid);
            if (email != null) {
                notificationService.send(new NotificationRequest(rid, e.getOrderId(), NotificationType.EMAIL, email, text[0], text[1]));
            }
            notificationService.send(new NotificationRequest(rid, e.getOrderId(), NotificationType.PUSH, rid.toString(), text[0], text[1].split("\n", 2)[0]));
            processedEventRepository.save(new ProcessedEvent(key, GROUP));
        }
    }

    private static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd.MM.yyyy");
    private static final DateTimeFormatter DATE_TIME = DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm");

    /** Turkish money format "5.280,00 TL". */
    static String money(BigDecimal v, String currency) {
        BigDecimal x = (v == null ? BigDecimal.ZERO : v).setScale(2, RoundingMode.HALF_EVEN);
        DecimalFormat f = new DecimalFormat("#,##0.00", DecimalFormatSymbols.getInstance(Locale.forLanguageTag("tr-TR")));
        return f.format(x) + " " + ("TRY".equals(currency) ? "TL" : currency);
    }

    /**
     * PERSONA-FIXES 9.4: the one refund sentence of screen, mail and help, "₺5.800,00 iade edildi. Tutarın kartınıza
     * yansıması bankanıza göre birkaç iş günü sürebilir."
     */
    static String refundDoneText(BigDecimal v, String currency) {
        BigDecimal x = (v == null ? BigDecimal.ZERO : v).setScale(2, RoundingMode.HALF_EVEN);
        DecimalFormat f = new DecimalFormat("#,##0.00", DecimalFormatSymbols.getInstance(Locale.forLanguageTag("tr-TR")));
        String amount = currency == null || "TRY".equals(currency) ? "₺" + f.format(x) : f.format(x) + " " + currency;
        return amount + " iade edildi. Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir.";
    }

    /**
     * DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3 (was SEAT-MAP-CONTRACT.md 6.3): the line of a ticket whose extra services
     * (seats or bags) the airline refused; null when none was refused. Amount as "₺450,00".
     */
    static String seatRefusedText(BigDecimal seatRefund) {
        if (seatRefund == null || seatRefund.signum() <= 0) return null;
        DecimalFormat f = new DecimalFormat("#,##0.00", DecimalFormatSymbols.getInstance(Locale.forLanguageTag("tr-TR")));
        return "Seçtiğiniz ek hizmetler (koltuk veya bagaj) havayolu tarafından onaylanmadı. Ücreti (₺"
                + f.format(seatRefund.setScale(2, RoundingMode.HALF_EVEN))
                + ") kartınıza iade edildi.";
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

    /** "01.01.2027 06:59 saatine kadar" (Istanbul time) for a deadline; the plain text when it cannot be read. */
    static String until(String s) {
        String w = when(s);
        if (w == null) return null;
        return w.matches("\\d{2}\\.\\d{2}\\.\\d{4} \\d{2}:\\d{2}") ? w + " saatine kadar" : w;
    }

    static String when(String s) {
        if (s == null) return null;
        try {
            java.time.Instant numeric = numericInstant(s);
            if (numeric != null) return numeric.atZone(ISTANBUL).format(DATE_TIME);
            if (s.length() == 10) return LocalDate.parse(s).format(DATE);
            if (s.endsWith("Z") || s.matches(".*[+-]\\d{2}:\\d{2}$")) {
                return java.time.OffsetDateTime.parse(s).atZoneSameInstant(ISTANBUL).format(DATE_TIME);
            }
            return LocalDateTime.parse(s).format(DATE_TIME);
        } catch (RuntimeException ex) {
            return s;
        }
    }

    /** "KDV 1.000,00 TL, Konaklama vergisi 100,00 TL"; empty without lines (TAX-ADMIN-CONTRACT.md section 4). */
    static String taxText(java.util.List<OrderEvent.TaxLine> lines, String currency) {
        if (lines == null || lines.isEmpty()) return "";
        StringBuilder sb = new StringBuilder();
        for (OrderEvent.TaxLine l : lines) {
            if (l == null || l.amount() == null) continue;
            if (sb.length() > 0) sb.append(", ");
            sb.append("KONAKLAMA_VERGISI".equals(l.type()) ? "Konaklama vergisi" : l.type()).append(" ").append(money(l.amount(), currency));
        }
        return sb.toString();
    }

    static String confirmationBody(OrderEvent e, String appBaseUrl) {
        return confirmationBody(e, appBaseUrl, java.util.Map.of());
    }

    /** PERSONA-FIXES 6.4: one passenger line (name and seat), "Yolcu" or "Misafir" for a hotel; null without passengers. */
    static String passengerLine(OrderEvent.Item i) {
        if (i.passengers() == null || i.passengers().isEmpty()) return null;
        StringBuilder sb = new StringBuilder();
        for (OrderEvent.Passenger p : i.passengers()) {
            if (p == null || p.name() == null || p.name().isBlank()) continue;
            if (sb.length() > 0) sb.append(", ");
            sb.append(p.name().trim());
            if (p.seat() != null && !p.seat().isBlank()) sb.append(" (koltuk ").append(p.seat().trim()).append(")");
        }
        if (sb.length() == 0) return null;
        return ("HOTEL".equals(i.vertical()) ? "Misafir: " : "Yolcu: ") + sb;
    }

    /**
     * sellers: supplier organization id to its name (looked up by the listener, may miss ids). Lines per item as on the order
     * page (PERSONA-FIXES 6.4): passengers or guest, booking code, cancellation condition and the seller or provider.
     */
    static String confirmationBody(OrderEvent e, String appBaseUrl, java.util.Map<UUID, String> sellers) {
        StringBuilder sb = new StringBuilder("Siparişiniz onaylandı. Sipariş no: ").append(e.getOrderId()).append("\n");
        if (e.getItems() != null) {
            for (OrderEvent.Item i : e.getItems()) {
                sb.append("- ").append(i.description());
                if (i.startsAt() != null && !descriptionHasDate(i.description(), i.startsAt())) { // skip when the description already has the date
                    sb.append(" (").append(when(i.startsAt()));
                    if (i.endsAt() != null) sb.append(" - ").append(when(i.endsAt()));
                    sb.append(")");
                }
                sb.append(": ").append(money(i.amount(), e.getCurrency())).append("\n");
                String taxes = taxText(i.taxLines(), e.getCurrency());
                if (!taxes.isEmpty()) sb.append("  Vergiler dahil: ").append(taxes).append("\n");
                String people = passengerLine(i);
                if (people != null) sb.append("  ").append(people).append("\n");
                if ("BUS".equals(i.vertical()) && i.pnr() != null && !i.pnr().isBlank()) {
                    sb.append("  Bilet kodu (PNR): ").append(i.pnr().trim()).append("\n");
                }
                if (i.cancelRuleText() != null && !i.cancelRuleText().isBlank()) {
                    sb.append("  İptal koşulu: ").append(i.cancelRuleText().trim()).append("\n");
                }
                String seller = sellers == null || i.supplierOrganizationId() == null ? null : sellers.get(i.supplierOrganizationId());
                if (!"FLIGHT".equals(i.vertical()) && seller != null && !seller.isBlank()) {
                    // a bus company is the carrier on the e-ticket (Waylo sells as agent), hotels and car rentals sell themselves
                    sb.append("BUS".equals(i.vertical()) ? "  Taşıyıcı: " : "  Satıcı: ").append(seller.trim()).append("\n");
                }
                if ("FLIGHT".equals(i.vertical())) {
                    // FLIGHT-AGENT-CONTRACT.md 2: Waylo sells as the airline's agent, the airline carries
                    sb.append("  Taşıyıcı: ").append(i.airline() == null || i.airline().isBlank() ? "Havayolu" : i.airline().trim()).append("\n");
                    sb.append("  Satıcı acente: Waylo Uçuş Satış\n");
                    if (i.serviceFee() != null && i.serviceFee().signum() > 0) {
                        sb.append("  Hizmet bedeli: ").append(money(i.serviceFee(), e.getCurrency()))
                                .append(" (müşteri iptalinde iade edilmez)\n");
                    }
                    if (Boolean.TRUE.equals(i.ticketingPending())) {
                        sb.append("  Biletiniz kesiliyor, kesilince ayrıca e-posta göndereceğiz.\n");
                    }
                    if (i.pnr() != null && !i.pnr().isBlank()) sb.append("  Rezervasyon kodu (PNR): ").append(i.pnr().trim()).append("\n");
                    if (i.ticketNumbers() != null && !i.ticketNumbers().isEmpty()) {
                        sb.append("  E-bilet no: ").append(String.join(", ", i.ticketNumbers())).append("\n");
                    }
                    if (Boolean.TRUE.equals(i.testMode())) sb.append("  Test modu: gerçek bilet kesilmez\n");
                    String seatLine = seatRefusedText(i.seatRefundAmount());
                    if (seatLine != null) sb.append("  ").append(seatLine).append("\n");
                }
            }
        }
        sb.append("Toplam: ").append(money(e.getTotalAmount(), e.getCurrency())).append("\n");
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
        if (qr) sb.append("QR kodunuz Seyahatlerim sayfasında.");
        if (qr && eTicket) sb.append("\n");
        if (eTicket) sb.append("E-biletiniz ve rezervasyon kodunuz Seyahatlerim sayfasında.");
        String base = appBaseUrl == null ? "" : appBaseUrl.trim();
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        if (!base.isEmpty() && e.getOrderId() != null) {
            // DECISIONS-3112 6.3: the order's own pre-information form and distance sales contract (durable copy)
            sb.append("\nÖn bilgilendirme formu ve mesafeli satış sözleşmesi: ").append(base).append("/orders/").append(e.getOrderId()).append("/sozlesme");
        }
        if (!base.isEmpty()) sb.append("\nSiparişinizi görmek için: ").append(base).append("/orders");
        return sb.toString();
    }

    /** FLIGHT_TICKETED: the late "Biletiniz kesildi" mail of a DUFFEL ticket (fox 08.12). */
    static String ticketedBody(OrderEvent e) {
        StringBuilder sb = new StringBuilder("Biletiniz kesildi. Sipariş no: ").append(e.getOrderId()).append("\n");
        if (e.getPnr() != null && !e.getPnr().isBlank()) sb.append("PNR: ").append(e.getPnr().trim()).append("\n");
        if (e.getTicketNumbers() != null && !e.getTicketNumbers().isEmpty()) {
            sb.append("E-bilet no: ").append(String.join(", ", e.getTicketNumbers())).append("\n");
        }
        if (e.getFlightSegments() != null) {
            for (OrderEvent.Segment s : e.getFlightSegments()) {
                sb.append("- ").append(s.flightNumber() == null ? "Uçuş" : s.flightNumber());
                if (s.departureAirport() != null && s.arrivalAirport() != null) {
                    sb.append(" ").append(s.departureAirport()).append(" - ").append(s.arrivalAirport());
                }
                if (s.departureTime() != null) {
                    sb.append(", ").append(when(s.departureTime()));
                    if (s.arrivalTime() != null) sb.append(" - ").append(when(s.arrivalTime()));
                }
                sb.append("\n");
            }
        }
        sb.append("Taşıyıcı: ").append(e.getAirline() == null || e.getAirline().isBlank() ? "Havayolu" : e.getAirline().trim()).append("\n");
        sb.append("Satıcı acente: Waylo Uçuş Satış");
        String seatLine = seatRefusedText(e.getSeatRefundAmount());
        if (seatLine != null) sb.append("\n").append(seatLine);
        if (e.isTestMode()) sb.append("\nTest modu: gerçek bilet kesilmez");
        return sb.toString();
    }

    /** FLIGHT_TICKETING_FAILED: reason, refund incl. service fee, card timing (fox 08.12). */
    static String ticketFailedBody(OrderEvent e) {
        StringBuilder sb = new StringBuilder("Biletiniz kesilemedi. Sipariş no: ").append(e.getOrderId()).append("\n");
        if (e.getCancelReason() != null && !e.getCancelReason().isBlank()) sb.append(e.getCancelReason().trim()).append("\n");
        sb.append("İade tutarı (hizmet bedeli dahil): ").append(money(e.getRefundAmount(), e.getCurrency())).append("\n");
        sb.append("İade 1-7 iş günü içinde kartınıza yansır.");
        if (e.isTestMode()) sb.append("\nTest modu: gerçek bilet kesilmez");
        return sb.toString();
    }

    static String refundBody(OrderEvent e) {
        boolean refunded = e.getRefundAmount() != null && e.getRefundAmount().signum() > 0;
        // BUS-COMPLIANCE section 5.4: the bus company cancelled the trip, the first line names it (push text too)
        String itemSubject = itemCancelSubject(e);
        String head = itemSubject != null
                ? itemSubject + ". Sipariş no: " + e.getOrderId() + "\n" + e.getItems().get(0).description() + "\nSiparişinizin diğer kalemleri geçerli.\n"
                + (e.getCancelReason() != null && !e.getCancelReason().isBlank() ? e.getCancelReason().trim() + "\n" : "")
                : e.getCancelReason() != null && !e.getCancelReason().isBlank()
                ? e.getCancelReason() + "\nSipariş no: " + e.getOrderId() + "\n"
                : "Siparişiniz iptal edildi. Sipariş no: " + e.getOrderId() + "\n";
        // section 5.2: a late bus cancellation gives an open ticket instead of money
        String openTicket = e.getOpenTicketCode() == null ? ""
                : "\nAçık bilet kodunuz: " + e.getOpenTicketCode()
                        + (e.getOpenTicketAmount() != null ? " (" + money(e.getOpenTicketAmount(), e.getCurrency()) + ")" : "")
                        + ". 6 ay içinde Waylo'da tüm otobüs firmalarının biletlerinde kullanabilirsiniz.";
        return head
                + (refunded ? java.util.Objects.requireNonNullElse(SplitRefundTexts.ownerLine(e), refundDoneText(e.getRefundAmount(), e.getCurrency()))
                        : e.getOpenTicketCode() != null ? "Para iadesi yapılmaz." : "İptal koşulları gereği iade yapılmayacaktır.")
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
