package com.waylo.notificationservice.service;

import com.waylo.notificationservice.domain.Notification;
import com.waylo.notificationservice.domain.NotificationStatus;
import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.dto.NotificationMapper;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.dto.NotificationResponse;
import com.waylo.notificationservice.exception.ResourceNotFoundException;
import com.waylo.notificationservice.repository.NotificationRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class NotificationServiceImplTest {

    @Mock
    private NotificationRepository repository;
    @Mock
    private NotificationMapper mapper;
    @Mock
    private EmailService emailService;
    @Mock
    private PushSender pushSender;
    @Mock
    private com.waylo.notificationservice.repository.DeviceTokenRepository deviceTokens;

    private NotificationServiceImpl service;

    private final UUID notificationId = UUID.randomUUID();
    private final UUID customerId = UUID.randomUUID();
    private final UUID bookingId = UUID.randomUUID();

    private NotificationServiceImpl newService() {
        return new NotificationServiceImpl(repository, mapper, emailService, pushSender, deviceTokens);
    }

    private Notification buildNotification(UUID id, NotificationStatus status) {
        Notification n = new Notification();
        n.setId(id);
        n.setCustomerId(customerId);
        n.setBookingId(bookingId);
        n.setType(NotificationType.EMAIL);
        n.setRecipient("test@waylo.com");
        n.setSubject("Subject");
        n.setBody("Body");
        n.setStatus(status);
        return n;
    }

    // --- send ---

    @Test
    void send_setsStatusSentAndSentAt() {
        service = newService();
        NotificationRequest request = new NotificationRequest(customerId, bookingId, NotificationType.EMAIL,
                "test@waylo.com", "Subject", "Body");
        Notification mapped = new Notification();
        mapped.setCustomerId(customerId);
        mapped.setBookingId(bookingId);
        mapped.setType(NotificationType.EMAIL);
        mapped.setRecipient("test@waylo.com");
        mapped.setSubject("Subject");
        mapped.setBody("Body");

        when(mapper.toEntity(request)).thenReturn(mapped);
        when(repository.save(any(Notification.class))).thenAnswer(inv -> inv.getArgument(0));
        NotificationResponse response = mock(NotificationResponse.class);
        when(mapper.toResponse(any(Notification.class))).thenReturn(response);

        when(emailService.deliver(eq("test@waylo.com"), eq("Subject"), anyString(), any())).thenReturn(EmailService.Delivery.SENT);

        NotificationResponse result = service.send(request);

        assertThat(result).isEqualTo(response);

        ArgumentCaptor<Notification> captor = ArgumentCaptor.forClass(Notification.class);
        verify(repository).save(captor.capture());
        Notification saved = captor.getValue();
        assertThat(saved.getStatus()).isEqualTo(NotificationStatus.SENT);
        assertThat(saved.getSentAt()).isNotNull();
    }

    // --- getById ---

    @Test
    void getById_found_returnsResponse() {
        service = newService();
        Notification notification = buildNotification(notificationId, NotificationStatus.SENT);
        NotificationResponse response = mock(NotificationResponse.class);

        when(repository.findById(notificationId)).thenReturn(Optional.of(notification));
        when(mapper.toResponse(notification)).thenReturn(response);

        NotificationResponse result = service.getById(notificationId);

        assertThat(result).isEqualTo(response);
    }

    @Test
    void getById_notFound_throwsException() {
        service = newService();
        when(repository.findById(notificationId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.getById(notificationId))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    // --- getAll ---

    @Test
    void getAll_returnsMappedList_newestFirstFromTheCappedQuery() {
        // F58: the admin list must come from the sorted, capped query, never the unsorted findAll().
        service = newService();
        Notification notification = buildNotification(notificationId, NotificationStatus.SENT);
        NotificationResponse response = mock(NotificationResponse.class);

        when(repository.findTop500ByOrderByCreatedAtDesc()).thenReturn(List.of(notification));
        when(mapper.toResponse(notification)).thenReturn(response);

        List<NotificationResponse> result = service.getAll();

        assertThat(result).containsExactly(response);
        verify(repository, never()).findAll();
    }

    // --- getByCustomerId ---

    @Test
    void getByCustomerId_returnsMappedList() {
        service = newService();
        Notification notification = buildNotification(notificationId, NotificationStatus.SENT);
        NotificationResponse response = mock(NotificationResponse.class);

        when(repository.findByCustomerIdOrderByCreatedAtDescIdDesc(customerId)).thenReturn(List.of(notification));
        when(mapper.toResponse(notification)).thenReturn(response);

        List<NotificationResponse> result = service.getByCustomerId(customerId);

        assertThat(result).containsExactly(response);
    }

    // --- getInbox (PERSONA-FIXES 9.7) ---

    @Test
    void getInbox_oneEntryPerEvent_pushRowWins() {
        service = newService();
        Notification email = buildNotification(UUID.randomUUID(), NotificationStatus.SENT);
        email.setSubject("Siparişiniz onaylandı");
        Notification push = buildNotification(UUID.randomUUID(), NotificationStatus.SENT);
        push.setSubject("Siparişiniz onaylandı");
        push.setType(NotificationType.PUSH);
        Notification other = buildNotification(UUID.randomUUID(), NotificationStatus.SENT);
        other.setSubject("Siparişiniz iptal edildi");
        NotificationResponse pushResp = mock(NotificationResponse.class);
        NotificationResponse otherResp = mock(NotificationResponse.class);
        when(repository.findByCustomerIdOrderByCreatedAtDescIdDesc(customerId)).thenReturn(List.of(email, push, other));
        when(mapper.toResponse(any())).thenAnswer(i -> response(i.getArgument(0)));

        assertThat(service.getInbox(customerId)).extracting(NotificationResponse::id)
                .containsExactlyInAnyOrder(push.getId(), other.getId());
    }

    static NotificationResponse response(Notification n) {
        return new NotificationResponse(n.getId(), n.getCustomerId(), n.getBookingId(), n.getType(), n.getRecipient(), n.getSubject(),
                n.getBody(), n.getStatus(), n.getRetryCount(), n.getSentAt(), n.getCreatedAt(), n.getUpdatedAt(), n.getNextAttemptAt(),
                n.getLastError());
    }

    @Test
    void getInbox_newestFirst_mergedEntryTakesTheTimeOfItsNewestRow() {
        service = newService();
        java.time.Instant t0 = java.time.Instant.parse("2026-12-31T07:00:00Z");
        Notification old = buildNotification(UUID.randomUUID(), NotificationStatus.SENT);
        old.setSubject("Siparişiniz onaylandı");
        old.setCreatedAt(t0);
        Notification push = buildNotification(UUID.randomUUID(), NotificationStatus.SENT);
        push.setSubject("Biletiniz iptal edildi");
        push.setType(NotificationType.PUSH);
        push.setCreatedAt(t0.plusSeconds(300));
        Notification email = buildNotification(UUID.randomUUID(), NotificationStatus.SENT);
        email.setSubject("Biletiniz iptal edildi");
        email.setCreatedAt(t0.plusSeconds(330)); // the e-mail row of the same event is 30 s newer than its push row
        Notification middle = buildNotification(UUID.randomUUID(), NotificationStatus.SENT);
        middle.setSubject("Payınızdan iade yapıldı");
        middle.setCreatedAt(t0.plusSeconds(310));
        // repository order: created_at desc
        when(repository.findByCustomerIdOrderByCreatedAtDescIdDesc(customerId)).thenReturn(List.of(email, middle, push, old));
        when(mapper.toResponse(any())).thenAnswer(i -> response(i.getArgument(0)));

        List<NotificationResponse> inbox = service.getInbox(customerId);
        assertThat(inbox).extracting(NotificationResponse::id).containsExactly(push.getId(), middle.getId(), old.getId());
        assertThat(inbox.get(0).createdAt()).isEqualTo(t0.plusSeconds(330));
        assertThat(inbox.get(0).type()).isEqualTo(NotificationType.PUSH);
    }

    @Test
    void getInbox_twoCancellationsTenMinutesApart_stayTwo_oneEventOnTwoChannels_isOne() {
        service = newService();
        java.time.Instant t0 = java.time.Instant.parse("2027-01-05T10:00:00Z");
        Notification firstEmail = buildNotification(UUID.randomUUID(), NotificationStatus.SENT);
        firstEmail.setSubject("Otel rezervasyonunuz iptal edildi");
        firstEmail.setCreatedAt(t0);
        Notification firstPush = buildNotification(UUID.randomUUID(), NotificationStatus.SENT);
        firstPush.setSubject("Otel rezervasyonunuz iptal edildi");
        firstPush.setType(NotificationType.PUSH);
        firstPush.setCreatedAt(t0.plusSeconds(3));
        Notification secondEmail = buildNotification(UUID.randomUUID(), NotificationStatus.SENT);
        secondEmail.setSubject("Otel rezervasyonunuz iptal edildi");
        secondEmail.setCreatedAt(t0.plusSeconds(600));
        NotificationResponse a = mock(NotificationResponse.class);
        NotificationResponse b = mock(NotificationResponse.class);
        when(repository.findByCustomerIdOrderByCreatedAtDescIdDesc(customerId)).thenReturn(List.of(secondEmail, firstPush, firstEmail));
        when(mapper.toResponse(any())).thenAnswer(i -> response(i.getArgument(0)));

        assertThat(service.getInbox(customerId)).extracting(NotificationResponse::id)
                .containsExactly(secondEmail.getId(), firstPush.getId()); // newest first
    }

    // --- getByBookingId ---

    @Test
    void getByBookingId_returnsMappedList() {
        service = newService();
        Notification notification = buildNotification(notificationId, NotificationStatus.SENT);
        NotificationResponse response = mock(NotificationResponse.class);

        when(repository.findByBookingId(bookingId)).thenReturn(List.of(notification));
        when(mapper.toResponse(notification)).thenReturn(response);

        List<NotificationResponse> result = service.getByBookingId(bookingId);

        assertThat(result).containsExactly(response);
    }

    // --- retry ---

    @Test
    void retry_incrementsRetryCountAndMarksSent() {
        service = newService();
        Notification notification = buildNotification(notificationId, NotificationStatus.FAILED);
        notification.setRetryCount(2);
        NotificationResponse response = mock(NotificationResponse.class);

        when(repository.findById(notificationId)).thenReturn(Optional.of(notification));
        when(repository.save(any(Notification.class))).thenAnswer(inv -> inv.getArgument(0));
        when(mapper.toResponse(any(Notification.class))).thenReturn(response);

        when(emailService.deliver(eq("test@waylo.com"), eq("Subject"), anyString(), any())).thenReturn(EmailService.Delivery.SENT);

        NotificationResponse result = service.retry(notificationId);

        assertThat(result).isEqualTo(response);

        ArgumentCaptor<Notification> captor = ArgumentCaptor.forClass(Notification.class);
        verify(repository).save(captor.capture());
        Notification saved = captor.getValue();
        assertThat(saved).isSameAs(notification);
        assertThat(saved.getRetryCount()).isEqualTo(3);
        assertThat(saved.getStatus()).isEqualTo(NotificationStatus.SENT);
        assertThat(saved.getSentAt()).isNotNull();
    }

    @Test
    void retry_notFound_throwsException() {
        service = newService();
        when(repository.findById(notificationId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.retry(notificationId))
                .isInstanceOf(ResourceNotFoundException.class);
    }
    // --- real delivery outcome ---

    private Notification mapped(NotificationType type, String recipient) {
        Notification n = new Notification();
        n.setCustomerId(customerId);
        n.setType(type);
        n.setRecipient(recipient);
        n.setSubject("Subject");
        n.setBody("Line <1>\nLine 2");
        return n;
    }

    private Notification sendAndCapture(NotificationType type, String recipient) {
        service = newService();
        NotificationRequest request = new NotificationRequest(customerId, bookingId, type, recipient, "Subject", "Body");
        when(mapper.toEntity(request)).thenReturn(mapped(type, recipient));
        when(repository.save(any(Notification.class))).thenAnswer(inv -> inv.getArgument(0));
        service.send(request);
        ArgumentCaptor<Notification> captor = ArgumentCaptor.forClass(Notification.class);
        verify(repository).save(captor.capture());
        return captor.getValue();
    }

    @Test
    void send_suppressedDomain_isRecordedAsSuppressedNotSent() {
        when(emailService.deliver(anyString(), anyString(), anyString(), any())).thenReturn(EmailService.Delivery.SUPPRESSED);
        Notification saved = sendAndCapture(NotificationType.EMAIL, "user@example.test");
        assertThat(saved.getStatus()).isEqualTo(NotificationStatus.SUPPRESSED);
        assertThat(saved.getSentAt()).isNull();
    }

    @Test
    void send_smtpFailure_isRecordedAsFailed() {
        when(emailService.deliver(anyString(), anyString(), anyString(), any())).thenThrow(new RuntimeException("smtp down"));
        Notification saved = sendAndCapture(NotificationType.EMAIL, "user@waylo.com");
        assertThat(saved.getStatus()).isEqualTo(NotificationStatus.FAILED);
        assertThat(saved.getSentAt()).isNull();
    }

    @Test
    void send_smsWithoutProvider_staysPending() {
        Notification saved = sendAndCapture(NotificationType.SMS, "+900000000000");
        assertThat(saved.getStatus()).isEqualTo(NotificationStatus.PENDING);
        org.mockito.Mockito.verifyNoInteractions(emailService);
    }

    @Test
    void send_htmlEscapesBody() {
        when(emailService.deliver(anyString(), anyString(), anyString(), any())).thenReturn(EmailService.Delivery.SENT);
        sendAndCapture(NotificationType.EMAIL, "user@waylo.com");
        ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
        verify(emailService).deliver(eq("user@waylo.com"), eq("Subject"), html.capture(), any());
        assertThat(html.getValue()).contains("Line &lt;1&gt;<br>Line 2").doesNotContain("<1>");
    }

    @Test
    void push_disabled_isSuppressed() {
        when(pushSender.isEnabled()).thenReturn(false);
        Notification saved = sendAndCapture(NotificationType.PUSH, customerId.toString());
        assertThat(saved.getStatus()).isEqualTo(NotificationStatus.SUPPRESSED);
        verify(pushSender, never()).send(any(), any(), any());
    }

    @Test
    void push_enabledNoDevices_isSuppressed() {
        when(pushSender.isEnabled()).thenReturn(true);
        when(deviceTokens.findByUserId(customerId)).thenReturn(List.of());
        Notification saved = sendAndCapture(NotificationType.PUSH, customerId.toString());
        assertThat(saved.getStatus()).isEqualTo(NotificationStatus.SUPPRESSED);
    }

    @Test
    void push_enabled_sendsAndRemovesInvalidTokens() {
        when(pushSender.isEnabled()).thenReturn(true);
        com.waylo.notificationservice.domain.DeviceToken good = new com.waylo.notificationservice.domain.DeviceToken(customerId, "ExponentPushToken[good]", "ios");
        com.waylo.notificationservice.domain.DeviceToken bad = new com.waylo.notificationservice.domain.DeviceToken(customerId, "ExponentPushToken[bad]", "ios");
        when(deviceTokens.findByUserId(customerId)).thenReturn(List.of(good, bad));
        when(pushSender.send(any(), any(), any())).thenReturn(java.util.Set.of("ExponentPushToken[bad]"));
        when(deviceTokens.findByTokenIn(java.util.Set.of("ExponentPushToken[bad]"))).thenReturn(List.of(bad));
        Notification saved = sendAndCapture(NotificationType.PUSH, customerId.toString());
        assertThat(saved.getStatus()).isEqualTo(NotificationStatus.SENT);
        assertThat(saved.getSentAt()).isNotNull();
        verify(deviceTokens).deleteAll(List.of(bad));
    }

    @Test
    void push_transportFailure_isFailed() {
        when(pushSender.isEnabled()).thenReturn(true);
        when(deviceTokens.findByUserId(customerId)).thenReturn(List.of(new com.waylo.notificationservice.domain.DeviceToken(customerId, "t", "ios")));
        when(pushSender.send(any(), any(), any())).thenThrow(new RuntimeException("expo down"));
        Notification saved = sendAndCapture(NotificationType.PUSH, customerId.toString());
        assertThat(saved.getStatus()).isEqualTo(NotificationStatus.FAILED);
    }
}
