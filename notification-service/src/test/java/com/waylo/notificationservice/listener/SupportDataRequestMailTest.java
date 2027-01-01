package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.SupportCaseUpdatedEvent;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** z6: "Verilerimi iste" gets its own confirming mail with the legal time (30 days), other cases do not. */
class SupportDataRequestMailTest {

    private static SupportCaseUpdatedEvent e(String kind, String topic, String role) {
        SupportCaseUpdatedEvent e = new SupportCaseUpdatedEvent();
        e.setKind(kind);
        e.setTopic(topic);
        e.setAuthorRole(role);
        return e;
    }

    @Test
    void onlyTheCustomersNewDataRequestIsConfirmed() {
        assertThat(SupportEventListener.isDataRequest(e("CREATED", "PERSONAL_DATA", "CUSTOMER"))).isTrue();
        assertThat(SupportEventListener.isDataRequest(e("CREATED", "GENERAL", "CUSTOMER"))).isFalse();
        assertThat(SupportEventListener.isDataRequest(e("ANSWERED", "PERSONAL_DATA", "ADMIN"))).isFalse();
        assertThat(SupportEventListener.DATA_REQUEST_BODY).contains("madde 11").contains("madde 13").contains("30 gün");
    }
}
