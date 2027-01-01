package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.SupportCaseUpdatedEvent;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** Support case topic (lane destek): shown where the order number is shown today, never "null". */
class SupportTopicTextTest {

    private static SupportCaseUpdatedEvent ev(UUID orderId, String topic) {
        SupportCaseUpdatedEvent e = new SupportCaseUpdatedEvent();
        e.setSubject("Sorum var");
        e.setOrderId(orderId);
        e.setTopic(topic);
        return e;
    }

    @Test
    void labelsPerTopic() {
        assertThat(SupportEventListener.topicLabel("GENERAL")).isEqualTo("Genel soru");
        assertThat(SupportEventListener.topicLabel("BEFORE_ORDER")).isEqualTo("Satın almadan önce bir soru");
        assertThat(SupportEventListener.topicLabel("ACCESSIBILITY")).isEqualTo("Erişilebilirlik ve özel ihtiyaç");
        assertThat(SupportEventListener.topicLabel("BUSINESS")).isEqualTo("İşletme başvurusu ve panel");
        assertThat(SupportEventListener.topicLabel("PERSONAL_DATA")).isEqualTo("Kişisel verilerim (KVKK)");
        assertThat(SupportEventListener.topicLabel("DATE_CHANGE")).isEqualTo("Tarih değişikliği");
        assertThat(SupportEventListener.topicLabel(null)).isNull();
        assertThat(SupportEventListener.topicLabel("SOMETHING_NEW")).isNull();
    }

    @Test
    void customerMailWithoutOrderShowsTheTopic() {
        assertThat(SupportEventListener.body("Sorum var", SupportEventListener.topicLabel("ACCESSIBILITY"), "https://w.test"))
                .contains("Talep türü: Erişilebilirlik ve özel ihtiyaç").doesNotContain("null");
    }

    @Test
    void customerMailWithoutTopicHasNoTopicLineAndNoNull() {
        assertThat(SupportEventListener.body("Sorum var", null, "https://w.test"))
                .doesNotContain("Talep türü").doesNotContain("null");
    }

    @Test
    void partnerMailWithOrderKeepsTheOrderNumber() {
        UUID order = UUID.randomUUID();
        assertThat(PartnerEventListener.supportBody(ev(order, "GENERAL"), true, "https://w.test"))
                .contains("Sipariş no: #" + order.toString().substring(0, 8)).doesNotContain("Talep türü")
                .startsWith("Siparişinizle ilgili yeni bir destek talebi açıldı.");
    }

    @Test
    void partnerMailWithoutOrderShowsTheTopic() {
        assertThat(PartnerEventListener.supportBody(ev(null, "BEFORE_ORDER"), true, "https://w.test"))
                .startsWith("Yeni bir destek talebi açıldı.").doesNotContain("Siparişinizle")
                .contains("Talep türü: Satın almadan önce bir soru").doesNotContain("Sipariş no").doesNotContain("null");
    }

    @Test
    void partnerMailWithoutOrderAndTopicHasNeitherLine() {
        assertThat(PartnerEventListener.supportBody(ev(null, null), false, "https://w.test"))
                .doesNotContain("Sipariş no").doesNotContain("Talep türü").doesNotContain("null");
    }

    @Test
    void companyQuestionMailAsksTheCompany() {
        var e = ev(java.util.UUID.randomUUID(), null);
        e.setKind("COMPANY_QUESTION");
        assertThat(PartnerEventListener.supportBody(e, false, "https://w.test"))
                .startsWith("Waylo destek ekibi bir destek talebinde sizden bilgi istiyor.")
                .contains("https://w.test/partner/support");
    }
}
