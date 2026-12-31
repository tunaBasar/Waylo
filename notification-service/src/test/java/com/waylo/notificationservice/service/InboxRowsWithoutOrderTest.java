package com.waylo.notificationservice.service;

import com.waylo.notificationservice.domain.Notification;
import com.waylo.notificationservice.domain.NotificationType;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** Bell list: one entry per event, also for decisions without an order (licence, live check 31.12). */
class InboxRowsWithoutOrderTest {

    private static Notification row(UUID booking, NotificationType type, String subject, Instant at) {
        Notification n = new Notification();
        n.setCustomerId(UUID.randomUUID());
        n.setBookingId(booking);
        n.setType(type);
        n.setSubject(subject);
        n.setCreatedAt(at);
        return n;
    }

    @Test
    void licenceDecisionWithoutOrderIsOneEntryPerDecision() {
        Instant t = Instant.parse("2026-12-31T04:02:57Z");
        List<Notification> rows = List.of(
                row(null, NotificationType.EMAIL, "Ehliyetiniz onaylanmadı", t),
                row(null, NotificationType.PUSH, "Ehliyetiniz onaylanmadı", t),
                row(null, NotificationType.EMAIL, "Ehliyetiniz onaylandı", t.plusSeconds(55)),
                row(null, NotificationType.PUSH, "Ehliyetiniz onaylandı", t.plusSeconds(55)));

        List<Notification> inbox = NotificationServiceImpl.inboxRows(rows);

        assertThat(inbox).extracting(Notification::getSubject).containsExactly("Ehliyetiniz onaylanmadı", "Ehliyetiniz onaylandı");
        assertThat(inbox).allSatisfy(n -> assertThat(n.getType()).isEqualTo(NotificationType.PUSH));
    }

    @Test
    void twoFriendRequestsWithinTwoMinutesStayTwoEntries() {
        Instant t = Instant.parse("2026-12-31T04:00:00Z");
        Notification aMail = row(null, NotificationType.EMAIL, "Yeni arkadaşlık isteği", t);
        aMail.setBody("Ece K. size arkadaşlık isteği gönderdi.\nhttps://w.test/friends");
        Notification aPush = row(null, NotificationType.PUSH, "Yeni arkadaşlık isteği", t);
        aPush.setBody("Ece K. size arkadaşlık isteği gönderdi.");
        Notification bMail = row(null, NotificationType.EMAIL, "Yeni arkadaşlık isteği", t.plusSeconds(30));
        bMail.setBody("Can T. size arkadaşlık isteği gönderdi.\nhttps://w.test/friends");
        Notification bPush = row(null, NotificationType.PUSH, "Yeni arkadaşlık isteği", t.plusSeconds(30));
        bPush.setBody("Can T. size arkadaşlık isteği gönderdi.");

        List<Notification> inbox = NotificationServiceImpl.inboxRows(List.of(aMail, aPush, bMail, bPush));

        assertThat(inbox).containsExactly(aPush, bPush);
    }

    @Test
    void sameSubjectWithoutOrderHoursApartStaysTwoEntries() {
        Instant t = Instant.parse("2026-12-31T04:00:00Z");
        List<Notification> rows = List.of(
                row(null, NotificationType.PUSH, "Ehliyetiniz onaylanmadı", t),
                row(null, NotificationType.EMAIL, "Ehliyetiniz onaylanmadı", t.plusSeconds(3600)));
        assertThat(NotificationServiceImpl.inboxRows(rows)).hasSize(2);
    }

    @Test
    void rowWithoutOrderNeverJoinsAnOrderEvent() {
        Instant t = Instant.parse("2026-12-31T04:00:00Z");
        List<Notification> rows = List.of(
                row(UUID.randomUUID(), NotificationType.EMAIL, "Siparişiniz onaylandı", t),
                row(null, NotificationType.PUSH, "Siparişiniz onaylandı", t));
        assertThat(NotificationServiceImpl.inboxRows(rows)).hasSize(2);
    }
}
