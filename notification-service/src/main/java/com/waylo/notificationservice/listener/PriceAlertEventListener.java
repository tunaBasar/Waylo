package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.domain.ProcessedEvent;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.PriceAlertEvent;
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
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

/**
 * price-alert-events (crm-service) -> one PUSH notification (also the in-app list). D130: a HOTEL alert also sends an e-mail
 * with the link (dates and party) and the way to stop the alert. Deduplicated by eventId.
 */
@Component
public class PriceAlertEventListener {

    private static final Logger log = LoggerFactory.getLogger(PriceAlertEventListener.class);
    private static final String GROUP = "notification-service";
    private static final Locale TR = Locale.forLanguageTag("tr-TR");
    private static final DateTimeFormatter DAY_MONTH = DateTimeFormatter.ofPattern("d MMMM", TR);

    private final ProcessedEventRepository processedEventRepository;
    private final NotificationService notificationService;
    private final String appBaseUrl;
    private final com.waylo.notificationservice.service.RecipientLanguage languages;
    private final com.waylo.notificationservice.client.CrmServiceClient crm;

    public PriceAlertEventListener(ProcessedEventRepository processedEventRepository,
                                   NotificationService notificationService,
                                   @Value("${waylo.mail.app-base-url:http://localhost:3000}") String appBaseUrl,
                                   com.waylo.notificationservice.service.RecipientLanguage languages,
                                   com.waylo.notificationservice.client.CrmServiceClient crm) {
        this.processedEventRepository = processedEventRepository;
        this.notificationService = notificationService;
        this.appBaseUrl = appBaseUrl;
        this.languages = languages;
        this.crm = crm;
    }

    @KafkaListener(topics = "price-alert-events", groupId = GROUP, containerFactory = "kafkaListenerContainerFactory")
    public void handlePriceAlertEvent(ConsumerRecord<String, Object> record, Acknowledgment ack) {
        try {
            if (record.value() instanceof PriceAlertEvent e && e.getCustomerId() != null) {
                com.waylo.notificationservice.text.MailText t = com.waylo.notificationservice.service.RecipientLanguage.of(languages, e.getCustomerId());
                String[] text = text(e, appBaseUrl, t);
                if (text != null && !processedEventRepository.existsByEventIdAndConsumerGroup(e.getEventId(), GROUP)) {
                    notificationService.send(new NotificationRequest(e.getCustomerId(), null, NotificationType.PUSH,
                            e.getCustomerId().toString(), text[0], text[1], t.stored()));
                    String to = "HOTEL".equals(e.getVertical()) ? email(e.getCustomerId()) : null;
                    if (to != null) {
                        notificationService.send(new NotificationRequest(e.getCustomerId(), null, NotificationType.EMAIL,
                                to, text[0], text[1] + "\n\n" + t.t("Bu alarmı kapatmak için: {link}", "link", stopLink(appBaseUrl)), t.stored()));
                    }
                    processedEventRepository.save(new ProcessedEvent(e.getEventId(), GROUP));
                }
            }
        } catch (RuntimeException ex) {
            // Propagate to the DefaultErrorHandler (retry, then <topic>.DLT). No ack here.
            log.error("Price alert event islenirken hata: {}", ex.getMessage(), ex);
            throw ex;
        }
        ack.acknowledge();
    }

    /** {subject, body} for PRICE_DROPPED, null for anything else. */
    static String[] text(PriceAlertEvent e, String appBaseUrl) {
        return text(e, appBaseUrl, com.waylo.notificationservice.text.MailText.TR);
    }

    /** {subject, body} for PRICE_DROPPED in the customer's language, null for anything else. */
    static String[] text(PriceAlertEvent e, String appBaseUrl, com.waylo.notificationservice.text.MailText t) {
        if (!"PRICE_DROPPED".equals(e.getEventType()) || e.getTravelDate() == null
                || e.getOldPrice() == null || e.getNewPrice() == null) {
            return null;
        }
        if ("HOTEL".equals(e.getVertical())) return hotelText(e, appBaseUrl, t);
        boolean bus = "BUS".equals(e.getVertical());
        String subject = t.t("Fiyat düştü: {from} → {to}, {date}", "from", e.getOrigin(), "to", e.getDestination(),
                "date", t.dayMonth().format(e.getTravelDate()));
        String body = t.t("En düşük fiyat kişi başı {old}'den {new}'ye indi.",
                "old", t.money(e.getOldPrice(), e.getCurrency()), "new", t.money(e.getNewPrice(), e.getCurrency()));
        String base = appBaseUrl == null ? "" : appBaseUrl.trim();
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        if (!base.isEmpty()) {
            String date = e.getTravelDate().toString();
            String link = bus
                    ? base + "/bus?from=" + enc(e.getOrigin()) + "&to=" + enc(e.getDestination()) + "&date=" + date
                    : base + "/flights?from=" + enc(e.getOrigin()) + "&to=" + enc(e.getDestination()) + "&date=" + date
                      + "&adults=" + Math.max(1, e.getAdults());
            body = body + "\n" + link;
        }
        return new String[]{subject, body};
    }

    /** D130: "Fiyat düştü: Kaleiçi Pansiyon, 12 Şubat - 15 Şubat" and the link with dates, party and rooms. */
    static String[] hotelText(PriceAlertEvent e, String appBaseUrl, com.waylo.notificationservice.text.MailText t) {
        String place = e.getHotelId() == null || "*".equals(e.getDestination()) ? e.getOrigin() : e.getDestination();
        String dates = t.dayMonth().format(e.getTravelDate()) + (e.getCheckOut() == null ? "" : " - " + t.dayMonth().format(e.getCheckOut()));
        String subject = t.t("Fiyat düştü: {place}, {dates}", "place", place, "dates", dates);
        String body = e.getWishedPrice() != null && e.getNewPrice().compareTo(e.getWishedPrice()) <= 0
                ? t.t("Konaklamanın en düşük toplamı {new}, istediğiniz {wish} fiyatın altında (önce {old}).",
                    "new", t.money(e.getNewPrice(), e.getCurrency()), "wish", t.money(e.getWishedPrice(), e.getCurrency()), "old", t.money(e.getOldPrice(), e.getCurrency()))
                : t.t("Konaklamanın en düşük toplamı {old}'den {new}'ye indi.",
                    "old", t.money(e.getOldPrice(), e.getCurrency()), "new", t.money(e.getNewPrice(), e.getCurrency()));
        String base = appBaseUrl == null ? "" : appBaseUrl.trim();
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        if (!base.isEmpty()) {
            String q = "checkIn=" + e.getTravelDate() + (e.getCheckOut() == null ? "" : "&checkOut=" + e.getCheckOut())
                    + "&adults=" + Math.max(1, e.getAdults()) + "&rooms=" + (e.getRooms() == null ? 1 : e.getRooms())
                    + (e.getChildrenAges() == null || e.getChildrenAges().isBlank() ? ""
                        : java.util.Arrays.stream(e.getChildrenAges().split(",")).map(String::trim).filter(x -> !x.isEmpty())
                            .map(x -> "&childrenAges=" + x).collect(java.util.stream.Collectors.joining()));
            String link = e.getHotelId() != null ? base + "/hotels/" + e.getHotelId() + "?" + q : base + "/hotels?city=" + enc(e.getOrigin()) + "&" + q;
            body = body + "\n" + link;
        }
        return new String[]{subject, body};
    }

    /** The page where the customer deletes an alert (unsubscribe of the price alert mail). */
    static String stopLink(String appBaseUrl) {
        String base = appBaseUrl == null ? "" : appBaseUrl.trim();
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        return base + "/price-alerts";
    }

    private String email(java.util.UUID customerId) {
        if (crm == null) return null;
        try {
            var r = crm.getById(customerId);
            return r == null || !r.success() || r.data() == null ? null : r.data().email();
        } catch (RuntimeException ex) {
            log.warn("Customer lookup failed for the price alert mail of {}: {}", customerId, ex.getMessage());
            return null;
        }
    }

    /** Turkish money format "1.650,00 TL" (same as OrderEventListener). */
    static String money(BigDecimal x, String currency) {
        DecimalFormat f = new DecimalFormat("#,##0.00", DecimalFormatSymbols.getInstance(TR));
        return f.format(x) + " " + (currency == null || "TRY".equals(currency) ? "TL" : currency);
    }

    private static String enc(String v) {
        return URLEncoder.encode(v == null ? "" : v, StandardCharsets.UTF_8).replace("+", "%20");
    }
}
