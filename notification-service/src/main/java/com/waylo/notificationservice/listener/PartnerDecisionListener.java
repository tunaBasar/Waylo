package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.client.AuthOrganizationClient;
import com.waylo.notificationservice.client.CrmServiceClient;
import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.domain.ProcessedEvent;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.PartnerEvent;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import com.waylo.notificationservice.service.NotificationService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * partner-events -> decision e-mails (PERSONA-FIXES 6.1-6.3). PARTNER_DECISION goes to the ACTIVE owners of the
 * organization, LICENCE_DECIDED to the customer (e-mail plus the in-app/push row of the app list). Same rules as
 * {@link PartnerEventListener}: its consumer group, processed once per event, a record older than 24 h is skipped, a failed
 * recipient lookup is logged and skipped. A value of another class or an unknown eventType is acknowledged and ignored; a
 * record that cannot be deserialized goes to partner-events.DLT through the error handler, so the consumer never stops.
 * Texts carry names only, never identity numbers, phone numbers or other organizations' items.
 */
@Component
public class PartnerDecisionListener {

    static final String GROUP = PartnerEventListener.GROUP;
    static final String TOPIC = "partner-events";

    private static final Logger log = LoggerFactory.getLogger(PartnerDecisionListener.class);

    private final ProcessedEventRepository processedEventRepository;
    private final AuthOrganizationClient authOrganizationClient;
    private final CrmServiceClient crmServiceClient;
    private final NotificationService notificationService;
    private final String appBaseUrl;
    private final Duration maxAge;
    private final com.waylo.notificationservice.service.RecipientLanguage languages;

    public PartnerDecisionListener(ProcessedEventRepository processedEventRepository,
                                   AuthOrganizationClient authOrganizationClient,
                                   CrmServiceClient crmServiceClient,
                                   NotificationService notificationService,
                                   @Value("${waylo.mail.app-base-url:http://localhost:3000}") String appBaseUrl,
                                   @Value("${waylo.mail.partner-event-max-age:PT24H}") Duration maxAge,
                                   com.waylo.notificationservice.service.RecipientLanguage languages) {
        this.processedEventRepository = processedEventRepository;
        this.authOrganizationClient = authOrganizationClient;
        this.crmServiceClient = crmServiceClient;
        this.notificationService = notificationService;
        this.appBaseUrl = appBaseUrl;
        this.maxAge = maxAge;
        this.languages = languages;
    }

    @KafkaListener(topics = TOPIC, groupId = GROUP, containerFactory = "kafkaListenerContainerFactory")
    public void handle(ConsumerRecord<String, Object> record, Acknowledgment ack) {
        try {
            if (record.value() instanceof PartnerEvent e && e.getEventId() != null
                    && ("PARTNER_DECISION".equals(e.getEventType()) || "LICENCE_DECIDED".equals(e.getEventType())
                        || CarReturnMailText.EVENT_TYPE.equals(e.getEventType()))
                    && !processedEventRepository.existsByEventIdAndConsumerGroup(e.getEventId(), GROUP)) {
                if (tooOld(record)) {
                    log.info("Skipping old partner decision (replay safety): eventId={}, recordTimestamp={}",
                            e.getEventId(), record.timestamp());
                } else if ("LICENCE_DECIDED".equals(e.getEventType())) {
                    sendLicence(e);
                } else if (CarReturnMailText.EVENT_TYPE.equals(e.getEventType())) {
                    com.waylo.notificationservice.text.MailText t = com.waylo.notificationservice.service.RecipientLanguage.of(languages, e.getUserId());
                    sendToCustomer(e.getUserId(), CarReturnMailText.customer(e, appBaseUrl, t), t.stored());
                } else {
                    String[] text = decisionText(e, appBaseUrl);
                    if (text != null) sendToOwners(e.getOrganizationId(), text[0], text[1]);
                    else log.warn("Unknown partner decision ignored: eventId={}, subjectType={}, decision={}",
                            e.getEventId(), e.getSubjectType(), e.getDecision());
                }
                processedEventRepository.save(new ProcessedEvent(e.getEventId(), GROUP));
            }
        } catch (RuntimeException ex) {
            log.error("Partner decision event islenirken hata: {}", ex.getMessage(), ex);
            throw ex;
        }
        ack.acknowledge();
    }

    /** Producer record timestamp as the age source (BaseEvent.occurredAt is reset on deserialization); missing counts as old. */
    private boolean tooOld(ConsumerRecord<String, Object> record) {
        long ts = record.timestamp();
        return ts <= 0 || Instant.ofEpochMilli(ts).isBefore(Instant.now().minus(maxAge));
    }

    private void sendToOwners(UUID organizationId, String subject, String body) {
        if (organizationId == null) return;
        List<String> emails;
        try {
            AuthOrganizationClient.OrganizationContacts c = authOrganizationClient.contacts(organizationId);
            emails = c == null || c.emails() == null ? List.of() : c.emails();
        } catch (Exception ex) {
            log.warn("Partner contacts lookup failed for organizationId={}: {}, skipping notification", organizationId, ex.getMessage());
            return;
        }
        if (emails.isEmpty()) log.warn("No active owner e-mail for organizationId={}, skipping notification", organizationId);
        for (String to : emails) {
            if (to == null || to.isBlank()) continue;
            // notifications.customer_id is NOT NULL: the organization id stands in for the recipient owner
            notificationService.send(new NotificationRequest(organizationId, null, NotificationType.EMAIL, to, subject, body));
        }
    }

    /** DECISIONS-3112 1.5: mail and app notification to a customer (same channels as the licence decision). */
    private void sendToCustomer(UUID userId, String[] text, String language) {
        if (userId == null) return;
        String email = null;
        try {
            CrmServiceClient.CustomerLookupResponse r = crmServiceClient.getById(userId);
            if (r != null && r.success() && r.data() != null) email = r.data().email();
        } catch (Exception ex) {
            log.warn("Customer lookup failed for userId={}: {}, mail skipped", userId, ex.getMessage());
        }
        if (email != null && !email.isBlank()) {
            notificationService.send(new NotificationRequest(userId, null, NotificationType.EMAIL, email, text[0], text[1], language));
        }
        notificationService.send(new NotificationRequest(userId, null, NotificationType.PUSH, userId.toString(),
                text[0], text[1].split("\n", 2)[0], language));
    }

    private void sendLicence(PartnerEvent e) {
        if (e.getUserId() == null) return;
        com.waylo.notificationservice.text.MailText t = com.waylo.notificationservice.service.RecipientLanguage.of(languages, e.getUserId());
        String[] text = licenceText(e, appBaseUrl, t);
        String email = null;
        try {
            CrmServiceClient.CustomerLookupResponse r = crmServiceClient.getById(e.getUserId());
            if (r != null && r.success() && r.data() != null) email = r.data().email();
        } catch (Exception ex) {
            log.warn("Customer lookup failed for userId={}: {}, licence mail skipped", e.getUserId(), ex.getMessage());
        }
        if (email != null && !email.isBlank()) {
            notificationService.send(new NotificationRequest(e.getUserId(), null, NotificationType.EMAIL, email, text[0], text[1], t.stored()));
        }
        // the app's notification list (PUSH row, SUPPRESSED without a device) carries the short text
        notificationService.send(new NotificationRequest(e.getUserId(), null, NotificationType.PUSH, e.getUserId().toString(),
                text[0], text[1].split("\n", 2)[0], t.stored()));
    }

    private static String base(String appBaseUrl) {
        String base = appBaseUrl == null ? "" : appBaseUrl.trim();
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        return base;
    }

    private static String clean(String s) {
        return s == null ? "" : s.strip().replaceAll("\\s+", " ");
    }

    /** "Başvurunuz onaylandı" etc. (6.3), body: one sentence, the reason when there is one, one link. Null = unknown pair. */
    /** What the approved company does next, by its kind (the mail used to say "satışa başlayabilirsiniz" before anything was listed). */
    static String nextStep(String businessType) {
        return switch (String.valueOf(businessType)) {
            case "HOTEL" -> "Şimdi otelinizi, oda tiplerinizi ve fiyatlarınızı ekleyip yayın talebi gönderebilirsiniz.";
            case "CAR_RENTAL" -> "Şimdi şubelerinizi, araçlarınızı ve fiyatlarınızı ekleyebilirsiniz.";
            case "BUS" -> "Şimdi otobüslerinizi ve seferlerinizi ekleyebilirsiniz.";
            case "TRAVEL_AGENCY" -> "Şimdi ilk turunuzu ekleyebilirsiniz. Turunuz Waylo incelemesinden sonra yayına girer.";
            default -> "Şimdi işletme panelinden ilanlarınızı ekleyebilirsiniz.";
        };
    }

    static String[] decisionText(PartnerEvent e, String appBaseUrl) {
        String name = clean(e.getSubjectName());
        String type = String.valueOf(e.getSubjectType());
        String decision = String.valueOf(e.getDecision());
        boolean approved = "APPROVED".equals(decision);
        String subject;
        String line;
        String path;
        switch (type) {
            case "ORGANIZATION" -> {
                path = "RETURNED".equals(decision) ? "/isletme/basvuru" : "/partner";
                switch (decision) {
                    case "APPROVED" -> { subject = "Başvurunuz onaylandı"; line = "İşletme başvurunuz onaylandı. " + nextStep(e.getBusinessType()); }
                    case "RETURNED", "REJECTED" -> { subject = "Başvurunuz geri çevrildi"; line = "İşletme başvurunuz geri çevrildi. Bilgilerinizi düzeltip yeniden gönderebilirsiniz."; }
                    case "SUSPENDED" -> { subject = "İşletmeniz askıya alındı"; line = "İşletmeniz askıya alındı, satışlarınız durduruldu."; }
                    default -> { return null; }
                }
            }
            case "DOCUMENT" -> {
                // without the event's link: the documents page of the producing service
                path = "car-rental-service".equals(e.getSource()) ? "/partner/car/documents"
                        : "bus-service".equals(e.getSource()) ? "/partner/bus/documents"
                        : "package-booking-service".equals(e.getSource()) ? "/partner/tour/documents" : "/partner/documents";
                if (approved) { subject = "Belgeniz onaylandı: " + name; line = "Belgeniz onaylandı: " + name + "."; }
                else if ("REJECTED".equals(decision) && Boolean.TRUE.equals(e.getRevoked())) { subject = "Belgenizin onayı geri alındı: " + name; line = "Belgenizin onayı geri alındı: " + name + ". Güncel belgeyi yeniden yükleyebilirsiniz."; }
                else if ("REJECTED".equals(decision)) { subject = "Belgeniz reddedildi: " + name; line = "Belgeniz reddedildi: " + name + ". Belgeyi yeniden yükleyebilirsiniz."; }
                else return null;
            }
            case "PUBLICATION" -> {
                path = "/partner";
                if (approved) { subject = "Oteliniz yayında: " + name; line = name + " artık müşterilere görünüyor."; }
                else if ("REJECTED".equals(decision)) { subject = "Yayın isteğiniz geri çevrildi: " + name; line = name + " için yayın isteğiniz geri çevrildi."; }
                else return null;
            }
            case "TOUR" -> {
                // DECISIONS-3112 8: a travel agency's tour, published or returned by the admin
                path = "/partner/tour";
                if (approved) { subject = "Turunuz yayında: " + name; line = name + " artık müşterilere görünüyor."; }
                else if ("RETURNED".equals(decision) || "REJECTED".equals(decision)) { subject = "Turunuz geri gönderildi: " + name; line = name + " yayına alınmadı. Turu düzeltip yeniden incelemeye gönderebilirsiniz."; }
                else return null;
            }
            case "TOUR_PHOTO" -> {
                path = "/partner/tour";
                if (approved) { subject = "Tur fotoğrafınız onaylandı: " + name; line = name + " turunun fotoğrafı onaylandı."; }
                else if ("REJECTED".equals(decision)) { subject = "Tur fotoğrafınız reddedildi: " + name; line = name + " turunun bir fotoğrafı reddedildi. Yeni bir fotoğraf yükleyebilirsiniz."; }
                else return null;
            }
            case "TOUR_DEPARTURE" -> {
                // DECISIONS-3112 8.4: decision day of a departure's minimum number of participants (package-booking job)
                path = "/partner/tour";
                String ask = " Turu yine de yapabilir ya da iptal edebilirsiniz. İptal ederseniz müşterilerin ödediği tutarın tamamı iade edilir.";
                if ("MIN_REMINDER".equals(decision)) {
                    subject = "Asgari katılım için karar günü yaklaşıyor: " + name;
                    line = name + " kalkışı asgari katılımcı sayısına henüz ulaşmadı. Karar günü 3 gün sonra." + ask;
                } else if ("MIN_DAY".equals(decision)) {
                    subject = "Asgari katılım için karar günü: " + name;
                    line = name + " kalkışı asgari katılımcı sayısına ulaşmadı ve karar günü bugün. Karar verene kadar bu kalkışa yeni satış yapılmaz." + ask;
                } else return null;
            }
            case "PAYOUT_PROFILE" -> {
                path = "/partner/earnings";
                if (approved) { subject = "Ödeme bilgileriniz onaylandı"; line = "Ödeme bilgileriniz onaylandı, hakedişleriniz bu bilgilerle ödenecek."; }
                else if ("REJECTED".equals(decision)) { subject = "Ödeme bilgileriniz onaylanmadı"; line = "Ödeme bilgileriniz onaylanmadı. Bilgilerinizi düzeltip yeniden gönderebilirsiniz."; }
                else return null;
            }
            case "BANK_ACCOUNT" -> {
                path = "/partner/earnings";
                if (approved) { subject = "Banka hesabınız onaylandı"; line = "Banka hesabınız onaylandı" + (name.isEmpty() ? "." : ": " + name + "."); }
                else if ("REJECTED".equals(decision)) { subject = "Banka hesabınız onaylanmadı"; line = "Banka hesabınız onaylanmadı" + (name.isEmpty() ? "." : ": " + name + ".") + " Hesap bilgilerinizi düzeltip yeniden gönderebilirsiniz."; }
                else return null;
            }
            case "RENTAL" -> {
                // DECISIONS-3112 2.3: Waylo cancelled a rental because the customer's licence was not approved
                path = "/partner/car/rentals";
                if (!"CANCELLED".equals(decision)) return null;
                subject = "Kiralama Waylo tarafından iptal edildi";
                line = "Bir kiralamanız Waylo tarafından ücretsiz iptal edildi" + (name.isEmpty() ? "." : " (" + name + ").")
                        + " Araç yeniden satışa açıldı, müşteriye tutarın tamamı iade edilir.";
            }
            case "RENTAL_RETURN" -> {
                String[] t = CarReturnMailText.companyReminder(e);
                if (t == null) return null;
                path = "/partner/car/rentals";
                subject = t[0];
                line = t[1];
            }
            default -> { return null; }
        }
        if (subject.endsWith(": ")) subject = subject.substring(0, subject.length() - 2);
        String reason = clean(e.getReason());
        String link = e.getLink() != null && e.getLink().startsWith("/") ? e.getLink() : path;
        StringBuilder body = new StringBuilder(line).append("\n");
        if (!reason.isEmpty()) body.append("Açıklama: ").append(reason).append("\n");
        body.append("Ayrıntıları görün: ").append(base(appBaseUrl)).append(link);
        return new String[] {subject, body.toString()};
    }

    /** "Ehliyetiniz onaylandı" / "Ehliyetiniz onaylanmadı" (6.3) with the reason and one link. */
    static final java.time.format.DateTimeFormatter DEADLINE_FORMAT = java.time.format.DateTimeFormatter
            .ofPattern("dd.MM.yyyy HH:mm").withZone(java.time.ZoneId.of("Europe/Istanbul"));
    static String[] licenceText(PartnerEvent e, String appBaseUrl) {
        return licenceText(e, appBaseUrl, com.waylo.notificationservice.text.MailText.TR);
    }

    /** The customer's licence decision in his language (the other decisions go to companies and stay Turkish). */
    static String[] licenceText(PartnerEvent e, String appBaseUrl, com.waylo.notificationservice.text.MailText t) {
        boolean approved = "APPROVED".equals(e.getDecision());
        String subject = approved ? t.t("Ehliyetiniz onaylandı") : t.t("Ehliyetiniz onaylanmadı");
        StringBuilder body = new StringBuilder(approved
                ? t.t("Ehliyetiniz onaylandı, araç kiralayabilirsiniz.")
                : t.t("Ehliyetiniz onaylanmadı. Bilgilerinizi düzeltip yeniden gönderebilirsiniz.")).append("\n");
        String reason = clean(e.getReason());
        if (!reason.isEmpty()) body.append(t.t("Açıklama: {reason}", "reason", t.t(reason))).append("\n");
        if (!approved && e.getDeadline() != null) {
            // DECISIONS-3112 2.2: a rental waits for this licence
            body.append(t.t("{date} tarihine kadar yeniden yükleyin, yoksa araç ücretsiz iptal edilir.",
                    "date", t.dateTime().withZone(java.time.ZoneId.of("Europe/Istanbul")).format(e.getDeadline()))).append("\n");
        }
        body.append(t.t("Ayrıntıları görün: {link}", "link", base(appBaseUrl) + "/profile"));
        return new String[] {subject, body.toString()};
    }
}
