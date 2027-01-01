package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.client.CrmServiceClient;
import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.domain.ProcessedEvent;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.GroupRequestUpdatedEvent;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import com.waylo.notificationservice.service.NotificationService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;

/**
 * DECISIONS-3112-CONTRACT 7.3: mails the customer about a group request (received, offer ready, accepted, declined,
 * expired, closed). The mail carries no prices or passenger data, only the link to the request page.
 */
@Component
public class GroupRequestEventListener {

    private static final Logger log = LoggerFactory.getLogger(GroupRequestEventListener.class);
    private static final String GROUP = "notification-service";

    private final ProcessedEventRepository processedEventRepository;
    private final CrmServiceClient crmServiceClient;
    private final NotificationService notificationService;
    private final String appBaseUrl;
    private final com.waylo.notificationservice.service.RecipientLanguage languages;

    public GroupRequestEventListener(ProcessedEventRepository processedEventRepository, CrmServiceClient crmServiceClient,
                                     NotificationService notificationService,
                                     @Value("${waylo.mail.app-base-url:http://localhost:3000}") String appBaseUrl,
                                     com.waylo.notificationservice.service.RecipientLanguage languages) {
        this.processedEventRepository = processedEventRepository;
        this.crmServiceClient = crmServiceClient;
        this.notificationService = notificationService;
        this.appBaseUrl = appBaseUrl;
        this.languages = languages;
    }

    @KafkaListener(topics = "group-request-events", groupId = GROUP, containerFactory = "kafkaListenerContainerFactory")
    public void handle(ConsumerRecord<String, Object> record, Acknowledgment ack) {
        try {
            if (record.value() instanceof GroupRequestUpdatedEvent e) handleUpdated(e);
        } catch (RuntimeException ex) {
            log.error("Group request event islenirken hata: {}", ex.getMessage(), ex);
            throw ex;
        }
        ack.acknowledge();
    }

    void handleUpdated(GroupRequestUpdatedEvent e) {
        if (subject(e.getKind()) == null || e.getCustomerId() == null) return;
        if (processedEventRepository.existsByEventIdAndConsumerGroup(e.getEventId(), GROUP)) return;
        String recipient = null;
        try {
            CrmServiceClient.CustomerLookupResponse r = crmServiceClient.getById(e.getCustomerId());
            if (r != null && r.success() && r.data() != null) recipient = r.data().email();
        } catch (Exception ex) {
            log.warn("Customer lookup failed for customerId={}: {}, skipping notification", e.getCustomerId(), ex.getMessage());
        }
        if (recipient != null) {
            com.waylo.notificationservice.text.MailText t = com.waylo.notificationservice.service.RecipientLanguage.of(languages, e.getCustomerId());
            notificationService.send(new NotificationRequest(e.getCustomerId(), null, NotificationType.EMAIL, recipient,
                    subject(e.getKind(), t), body(e, appBaseUrl, t), t.stored()));
        }
        processedEventRepository.save(new ProcessedEvent(e.getEventId(), GROUP));
    }

    static String subject(String kind) {
        return subject(kind, com.waylo.notificationservice.text.MailText.TR);
    }

    /** DECISIONS-3112 9.3: subject and body in the customer's language. */
    static String subject(String kind, com.waylo.notificationservice.text.MailText t) {
        if (kind == null) return null;
        return switch (kind) {
            case "RECEIVED" -> t.t("Grup talebinizi aldık");
            case "OFFERED" -> t.t("Grup teklifiniz hazır");
            case "ACCEPTED" -> t.t("Grup teklifini kabul ettiniz");
            case "DECLINED" -> t.t("Grup teklifini reddettiniz");
            case "EXPIRED" -> t.t("Grup teklifinin süresi doldu");
            case "CLOSED" -> t.t("Grup talebiniz kapatıldı");
            case "MESSAGE" -> t.t("Grup talebinize operasyon ekibinden mesaj var");
            case "STEP" -> t.t("Grup talebinizde bir adım tamamlandı");
            default -> null;
        };
    }

    /** D152 (3): the step operations ticked; sıradaki adımlar talep sayfasında. */
    static String stepText(String step, com.waylo.notificationservice.text.MailText t) {
        String done = switch (step == null ? "" : step) {
            case "CONTRACT_SENT" -> t.t("Sözleşme ve ödeme bilgisi size gönderildi.");
            case "DEPOSIT_RECEIVED" -> t.t("Kaporanız operasyon ekibimize ulaştı.");
            case "CONFIRMED" -> t.t("Grup yolculuğunuz kesinleşti.");
            default -> t.t("Grup talebinizde bir adım tamamlandı.");
        };
        return done + " " + t.t("Sıradaki adımları talep sayfanızda tarihleriyle görürsünüz.");
    }

    static String body(GroupRequestUpdatedEvent e, String appBaseUrl) {
        return body(e, appBaseUrl, com.waylo.notificationservice.text.MailText.TR);
    }

    static String body(GroupRequestUpdatedEvent e, String appBaseUrl, com.waylo.notificationservice.text.MailText t) {
        StringBuilder sb = new StringBuilder();
        if (e.getOrganizationName() != null && !e.getOrganizationName().isBlank()) {
            sb.append(t.t("Kurum: {name}", "name", e.getOrganizationName().trim())).append("\n\n");
        }
        sb.append(switch (e.getKind()) {
            case "RECEIVED" -> t.t("Grup talebiniz bize ulaştı. Operasyon ekibimiz talebinizi inceleyip size teklif hazırlayacak.");
            case "OFFERED" -> t.t("Talebiniz için teklif hazırladık. Teklifi görmek, yazdırmak ve kabul etmek ya da reddetmek için talep sayfanızı açın.");
            case "ACCEPTED" -> t.t("Teklifi kabul ettiniz. Ödeme bu aşamada alınmaz: operasyon ekibimiz ödeme ve sonraki adımlar için sizinle iletişime geçecek.");
            case "DECLINED" -> t.t("Teklifi reddettiniz. Yeni bir teklif isterseniz talep sayfanızdan bize yazabilirsiniz.");
            case "EXPIRED" -> t.t("Teklifin geçerlilik süresi doldu. Yeni bir teklif için bizimle iletişime geçebilirsiniz.");
            case "MESSAGE" -> t.t("Operasyon ekibimiz grup talebinize yazdı. Mesajı okumak ve yanıtlamak için talep sayfanızı açın.");
            case "STEP" -> stepText(e.getStep(), t);
            default -> t.t("Grup talebiniz kapatıldı.");
        });
        if ("OFFERED".equals(e.getKind()) && e.getOffer() != null) sb.append("\n\n").append(offerText(e.getOffer(), t));
        String base = appBaseUrl == null ? "" : appBaseUrl.trim();
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        if (!base.isEmpty() && e.getRequestId() != null) {
            sb.append("\n").append(t.t("Talebiniz: {url}", "url", base + "/kurumsal/talepler/" + e.getRequestId()));
        }
        return sb.toString();
    }

    /**
     * COMPANY-CUSTOMERS-CONTRACT 1.5: the offer in the mail (lines, sums, validity). The seller stands on the offer page:
     * this service does not hold the company values.
     */
    static String offerText(GroupRequestUpdatedEvent.OfferSummary o, com.waylo.notificationservice.text.MailText t) {
        StringBuilder sb = new StringBuilder();
        sb.append(t.t("Teklif, sürüm {n}", "n", o.versionNo())).append('\n');
        if (o.lines() != null) {
            for (GroupRequestUpdatedEvent.OfferLine l : o.lines()) {
                sb.append("- ").append(l.description()).append(", ").append(t.t("{count} adet", "count", l.quantity()))
                        .append(": ").append(t.money(l.amount(), "TRY")).append('\n');
                // w1-operasyon-4: the line's base and taxes, so that the lines add up to the base below to the kuruş
                if (l.base() != null && l.vat() != null) {
                    sb.append("  ").append(l.accommodationTax() != null && l.accommodationTax().signum() > 0
                            ? t.t("Matrah {base}, KDV {vat}, konaklama vergisi {tax}", "base", t.money(l.base(), "TRY"), "vat", t.money(l.vat(), "TRY"), "tax", t.money(l.accommodationTax(), "TRY"))
                            : t.t("Matrah {base}, KDV {vat}", "base", t.money(l.base(), "TRY"), "vat", t.money(l.vat(), "TRY"))).append('\n');
                }
            }
        }
        if (o.base() != null) sb.append(t.t("Matrah: {amount}", "amount", t.money(o.base(), "TRY"))).append('\n');
        if (o.vat() != null) {
            for (GroupRequestUpdatedEvent.VatLine v : o.vat()) {
                sb.append(t.t("KDV %{rate}: {amount}", "rate", v.rate().stripTrailingZeros().toPlainString(), "amount", t.money(v.amount(), "TRY"))).append('\n');
            }
        }
        if (o.accommodationTax() != null && o.accommodationTax().signum() > 0) {
            sb.append(t.t("Konaklama vergisi: {amount}", "amount", t.money(o.accommodationTax(), "TRY"))).append('\n');
        }
        sb.append(t.t("Toplam (vergiler dahil): {amount}", "amount", t.money(o.total(), "TRY"))).append('\n');
        if (o.perPerson() != null) {
            sb.append(t.t("Kişi başı ({people} kişi): {amount}", "people", o.people(), "amount", t.money(o.perPerson(), "TRY"))).append('\n');
        }
        if (o.validUntil() != null && o.validUntil().matches("\\d{4}-\\d{2}-\\d{2}")) {
            String[] p = o.validUntil().split("-");
            String day = t.english() ? p[2] + "/" + p[1] + "/" + p[0] : p[2] + "." + p[1] + "." + p[0];
            sb.append(t.t("Son geçerlilik günü: {date}", "date", day)).append('\n');
        }
        sb.append(t.t("Satıcı bilgisi, program, dahil olanlar ve koşullar teklif sayfasında yazar."));
        return sb.toString();
    }
}
