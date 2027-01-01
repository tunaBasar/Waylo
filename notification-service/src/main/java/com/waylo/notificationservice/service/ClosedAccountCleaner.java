package com.waylo.notificationservice.service;

import jakarta.persistence.EntityManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/**
 * D144 2: after an account is closed (USER_DELETED): push tokens and in-app / push / SMS rows are deleted. Order mails
 * stay as proof that they were sent: type, order id, time and status; address, subject and body are removed. Auth mails
 * (codes, notices) without an order go. Idempotent: a second run changes nothing.
 */
@Service
public class ClosedAccountCleaner {

    private static final Logger log = LoggerFactory.getLogger(ClosedAccountCleaner.class);
    static final String ERASED_RECIPIENT = "silindi";

    private final EntityManager em;

    public ClosedAccountCleaner(EntityManager em) {
        this.em = em;
    }

    @Transactional
    public void erase(UUID userId) {
        int tokens = em.createQuery("delete from DeviceToken d where d.userId = :u").setParameter("u", userId).executeUpdate();
        int gone = em.createQuery("delete from Notification n where n.customerId = :u and (n.type <> com.waylo.notificationservice.domain.NotificationType.EMAIL or n.bookingId is null)")
                .setParameter("u", userId).executeUpdate();
        int kept = em.createQuery("update Notification n set n.recipient = :r, n.subject = null, n.body = '', n.lastError = null"
                        + " where n.customerId = :u and n.type = com.waylo.notificationservice.domain.NotificationType.EMAIL and n.bookingId is not null and n.recipient <> :r")
                .setParameter("u", userId).setParameter("r", ERASED_RECIPIENT).executeUpdate();
        log.info("Closed account: {} push tokens and {} notifications deleted, {} order mails kept without address and text", tokens, gone, kept);
    }
}
