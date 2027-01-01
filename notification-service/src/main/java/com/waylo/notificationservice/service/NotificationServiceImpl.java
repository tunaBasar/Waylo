package com.waylo.notificationservice.service;

import com.waylo.observability.BusinessMetrics;
import com.waylo.notificationservice.domain.DeviceToken;
import com.waylo.notificationservice.domain.Notification;
import com.waylo.notificationservice.domain.NotificationStatus;
import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.dto.NotificationMapper;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.dto.NotificationResponse;
import com.waylo.notificationservice.exception.BusinessRuleException;
import com.waylo.notificationservice.exception.ResourceNotFoundException;
import com.waylo.notificationservice.repository.DeviceTokenRepository;
import com.waylo.notificationservice.repository.NotificationRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
@Transactional
public class NotificationServiceImpl implements NotificationService {

    /** Only links to our own site become links in a mail (abuse check 01.01.2027). */
    @org.springframework.beans.factory.annotation.Value("${waylo.mail.app-base-url:http://localhost:3000}")
    private String appBaseUrl;

    private static final Logger log = LoggerFactory.getLogger(NotificationServiceImpl.class);

    private final NotificationRepository repository;
    private final NotificationMapper mapper;
    private final EmailService emailService;
    private final PushSender pushSender;
    private final DeviceTokenRepository deviceTokens;

    @Value("${waylo.notifications.retry.max-attempts:5}")
    private int maxAttempts = 5;

    public NotificationServiceImpl(NotificationRepository repository, NotificationMapper mapper, EmailService emailService,
                                   PushSender pushSender, DeviceTokenRepository deviceTokens) {
        this.repository = repository;
        this.mapper = mapper;
        this.emailService = emailService;
        this.pushSender = pushSender;
        this.deviceTokens = deviceTokens;
    }

    /**
     * Records the real delivery outcome. EMAIL goes through {@link EmailService#deliver}: SENT only when SMTP accepted it,
     * SUPPRESSED for reserved/test domains, FAILED on SMTP error (retry can try again). PUSH goes through {@link PushSender}. SMS has no provider yet,
     * so they stay PENDING instead of claiming to be sent.
     */
    private void attempt(Notification notification) {
        deliver(notification);
        String outcome = null;
        if (notification.getStatus() == NotificationStatus.SENT) {
            notification.setNextAttemptAt(null);
            notification.setLastError(null);
            outcome = "sent";
        } else if (notification.getStatus() == NotificationStatus.FAILED) {
            if (notification.getRetryCount() >= maxAttempts) {
                notification.setStatus(NotificationStatus.GAVE_UP);
                notification.setNextAttemptAt(null);
                outcome = "gave_up";
            } else {
                notification.setNextAttemptAt(Instant.now().plus(DeliveryBackoff.delay(notification.getRetryCount())));
                outcome = "failed";
            }
        }
        BusinessMetrics.increment("waylo.notifications", "channel", String.valueOf(notification.getType()),
                "status", String.valueOf(notification.getStatus()));
        if (outcome != null) {
            BusinessMetrics.increment("waylo.notifications.delivery", "channel", String.valueOf(notification.getType()),
                    "outcome", outcome);
        }
    }

    private void deliver(Notification notification) {
        if (notification.getType() == NotificationType.PUSH) {
            attemptPush(notification);
            return;
        }
        if (notification.getType() != NotificationType.EMAIL) {
            notification.setStatus(NotificationStatus.PENDING);
            return;
        }
        try {
            String html = com.waylo.notificationservice.text.MailBody.toHtml(notification.getBody(), notification.getSubject(), appBaseUrl);
            EmailService.Delivery d = emailService.deliver(notification.getRecipient(), notification.getSubject(), html, notification.getLanguage());
            notification.setStatus(d == EmailService.Delivery.SENT ? NotificationStatus.SENT : NotificationStatus.SUPPRESSED);
            if (d == EmailService.Delivery.SENT) notification.setSentAt(Instant.now());
        } catch (RuntimeException ex) {
            log.warn("Notification delivery failed: id={}, error={}", notification.getId(), ex.getClass().getSimpleName());
            notification.setStatus(NotificationStatus.FAILED);
            notification.setLastError(ex.getClass().getSimpleName());
        }
    }

    /** PUSH: SUPPRESSED when the provider is disabled or the customer has no device, FAILED on transport error. */
    private void attemptPush(Notification notification) {
        if (!pushSender.isEnabled()) {
            notification.setStatus(NotificationStatus.SUPPRESSED);
            return;
        }
        try {
            List<String> tokens = deviceTokens.findByUserId(notification.getCustomerId()).stream().map(DeviceToken::getToken).toList();
            if (tokens.isEmpty()) {
                notification.setStatus(NotificationStatus.SUPPRESSED);
                return;
            }
            Set<String> invalid = pushSender.send(tokens, notification.getSubject(), notification.getBody());
            if (!invalid.isEmpty()) deviceTokens.deleteAll(deviceTokens.findByTokenIn(invalid));
            notification.setStatus(NotificationStatus.SENT);
            notification.setSentAt(Instant.now());
        } catch (RuntimeException ex) {
            log.warn("Push delivery failed: id={}, error={}", notification.getId(), ex.getClass().getSimpleName());
            notification.setStatus(NotificationStatus.FAILED);
            notification.setLastError(ex.getClass().getSimpleName());
        }
    }

    static String escape(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }

    @Override
    public NotificationResponse send(NotificationRequest request) {
        Notification notification = mapper.toEntity(request);
        attempt(notification);
        notification = repository.save(notification);
        log.info("Notification recorded: id={}, type={}, status={}",
                notification.getId(), notification.getType(), notification.getStatus());
        return mapper.toResponse(notification);
    }

    @Override @Transactional(readOnly = true)
    public NotificationResponse getById(UUID id) {
        return mapper.toResponse(findOrThrow(id));
    }

    @Override @Transactional(readOnly = true)
    public AdminPage adminPage(java.util.Collection<NotificationStatus> statuses, int page, int size) {
        var p = repository.findByStatusIn(statuses, org.springframework.data.domain.PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100),
                org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC, "createdAt", "id")));
        return new AdminPage(p.getContent().stream().map(mapper::toResponse).toList(), p.getTotalElements());
    }

    @Override @Transactional(readOnly = true)
    public List<NotificationResponse> getAll() {
        return repository.findTop500ByOrderByCreatedAtDesc().stream().map(mapper::toResponse).toList();
    }

    @Override @Transactional(readOnly = true)
    public List<NotificationResponse> getByCustomerId(UUID customerId) {
        return repository.findByCustomerIdOrderByCreatedAtDescIdDesc(customerId).stream().map(mapper::toResponse).toList();
    }

    @Override @Transactional(readOnly = true)
    public List<NotificationResponse> getInbox(UUID customerId) {
        return inbox(repository.findByCustomerIdOrderByCreatedAtDescIdDesc(customerId), mapper::toResponse);
    }

    /**
     * The bell, newest first: one entry per event (see {@link #inboxRows}); a merged entry takes the time of the event's
     * newest row, then entries are ordered by that time descending, then id descending (string order, like PostgreSQL).
     */
    static List<NotificationResponse> inbox(List<Notification> rows, java.util.function.Function<Notification, NotificationResponse> map) {
        return groups(rows).stream().map(g -> {
            NotificationResponse r = map.apply(shown(g));
            Instant newest = g.stream().map(Notification::getCreatedAt).filter(java.util.Objects::nonNull)
                    .max(java.util.Comparator.naturalOrder()).orElse(r.createdAt());
            return new NotificationResponse(r.id(), r.customerId(), r.bookingId(), r.type(), r.recipient(), r.subject(), r.body(),
                    r.status(), r.retryCount(), r.sentAt(), newest, r.updatedAt(), r.nextAttemptAt(), r.lastError());
        }).sorted(java.util.Comparator.comparing(NotificationResponse::createdAt, java.util.Comparator.nullsLast(java.util.Comparator.<Instant>reverseOrder()))
                .thenComparing(r -> String.valueOf(r.id()), java.util.Comparator.reverseOrder())).toList();
    }

    /**
     * PERSONA-FIXES 9.7: one event gives one entry in the bell. Rows are one event when they share booking and subject,
     * were created within 2 minutes of each other and come on different channels (EMAIL, PUSH, SMS); the PUSH row
     * is shown. Two events of one order with the same subject (two cancellations) stay two entries.
     */
    static List<Notification> inboxRows(List<Notification> rows) {
        return groups(rows).stream().map(NotificationServiceImpl::shown).toList();
    }

    private static Notification shown(List<Notification> g) {
        return g.stream().filter(x -> x.getType() == NotificationType.PUSH).findFirst().orElse(g.get(0));
    }

    private static List<List<Notification>> groups(List<Notification> rows) {
        List<List<Notification>> events = new java.util.ArrayList<>();
        for (Notification n : rows) {
            // rows without an order (licence and partner decisions) group the same way: bookingId null on both rows
            List<Notification> event = events.stream()
                    .filter(g -> sameEvent(g, n)).findFirst().orElse(null);
            if (event == null) {
                events.add(new java.util.ArrayList<>(List.of(n)));
            } else {
                event.add(n);
            }
        }
        return events;
    }

    private static String firstLine(String body) {
        return body == null ? null : body.split("\n", 2)[0].strip();
    }

    private static boolean sameFirstLine(Notification a, Notification b) {
        String la = firstLine(a.getBody());
        String lb = firstLine(b.getBody());
        if (java.util.Objects.equals(la, lb)) return true;
        if (la == null || lb == null || la.isEmpty() || lb.isEmpty()) return false;
        if (a.getType() == NotificationType.PUSH && b.getType() != NotificationType.PUSH) return la.startsWith(lb);
        if (b.getType() == NotificationType.PUSH && a.getType() != NotificationType.PUSH) return lb.startsWith(la);
        return false;
    }

    private static boolean sameEvent(List<Notification> event, Notification n) {
        Notification first = event.get(0);
        if (!java.util.Objects.equals(n.getBookingId(), first.getBookingId()) || !java.util.Objects.equals(n.getSubject(), first.getSubject())) {
            return false;
        }
        // PERSONA-FIXES 12.6: two friend requests (same subject, no booking) differ in the first body line; the PUSH row
        // carries the first line of the e-mail body, so one event's rows always agree on it (D139: the PUSH row may add the
        // amount and the reason after it, so a PUSH line that begins with the other row's line is the same event)
        if (!sameFirstLine(n, first)) {
            return false;
        }
        if (event.stream().anyMatch(x -> x.getType() == n.getType())) {
            return false;
        }
        if (n.getCreatedAt() == null || first.getCreatedAt() == null) {
            return true;
        }
        return Math.abs(java.time.Duration.between(first.getCreatedAt(), n.getCreatedAt()).toSeconds()) <= 120;
    }

    @Override @Transactional(readOnly = true)
    public List<NotificationResponse> getByBookingId(UUID bookingId) {
        return repository.findByBookingId(bookingId).stream().map(mapper::toResponse).toList();
    }

    @Override
    public NotificationResponse retry(UUID id) {
        Notification notification = findOrThrow(id);
        if (notification.getStatus() == NotificationStatus.SENT) {
            throw new BusinessRuleException("Notification already sent");
        }
        notification.setNextAttemptAt(Instant.now());
        retryAttempt(notification);
        log.info("Notification retried: id={}, retryCount={}, status={}", notification.getId(), notification.getRetryCount(), notification.getStatus());
        return mapper.toResponse(notification);
    }

    @Override
    public int retryDue(int batchSize) {
        List<Notification> due = repository.claimDueForRetry(Instant.now(), maxAttempts, batchSize);
        for (Notification n : due) {
            retryAttempt(n);
            log.info("Notification auto-retried: id={}, retryCount={}, status={}", n.getId(), n.getRetryCount(), n.getStatus());
        }
        return due.size();
    }

    /** One retry through the same send path as the first attempt. */
    private void retryAttempt(Notification notification) {
        notification.setRetryCount(notification.getRetryCount() + 1);
        attempt(notification);
        repository.save(notification);
    }

    @Override @Transactional(readOnly = true)
    public List<NotificationResponse> getByStatus(NotificationStatus status) {
        return repository.findTop500ByStatusOrderByCreatedAtDesc(status).stream().map(mapper::toResponse).toList();
    }

    private Notification findOrThrow(UUID id) {
        return repository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Notification", "id", id));
    }
}
