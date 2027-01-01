package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.event.OrderPaidEvent;
import com.waylo.packagebookingservice.exception.AuthenticationRequiredException;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.exception.ResourceNotFoundException;
import com.waylo.packagebookingservice.repository.CustomerInvoiceProfileRepository;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.UUID;

/**
 * COMPANY-CUSTOMERS-CONTRACT 3.4 "Muhasebeye gönder": mails the document of an own paid order to the accounting address
 * stored with the company invoice data. No free text, no other address, at most 5 per customer and Istanbul day, so
 * nobody can use Waylo to send mail to strangers. The mail is the paid mail's content (notification-service).
 */
@Service
public class AccountingSendService {

    public static final int DAILY_LIMIT = 5;
    public static final String EVENT_TYPE = "ORDER_DOCUMENT_ACCOUNTING";
    private static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");

    private final OrderRepository orders;
    private final OrderItemRepository items;
    private final CustomerInvoiceProfileRepository profiles;
    private final OrderServiceImpl orderService;
    private final OrderEventPublisher publisher;
    private final JdbcTemplate jdbc;
    private final Clock clock;

    public AccountingSendService(OrderRepository orders, OrderItemRepository items, CustomerInvoiceProfileRepository profiles,
                                 OrderServiceImpl orderService, OrderEventPublisher publisher, JdbcTemplate jdbc, Clock clock) {
        this.orders = orders;
        this.items = items;
        this.profiles = profiles;
        this.orderService = orderService;
        this.publisher = publisher;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    public record SendResult(String sentTo, int sentToday, int limit) {}

    @Transactional
    public SendResult send(UUID userId, UUID orderId) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        Order order = orders.findById(orderId).filter(o -> userId.equals(o.getCustomerId()))
                .orElseThrow(() -> new ResourceNotFoundException("Order", "id", orderId));
        if (!OrderInvoiceService.paid(order)) {
            throw new BusinessRuleException("ORDER_NOT_PAID", "Belgeyi yalnız ödenmiş bir sipariş için gönderebilirsiniz.");
        }
        String to = profiles.findById(userId).map(p -> p.getAccountingEmail()).orElse(null);
        if (to == null || to.isBlank()) {
            throw new BusinessRuleException("ACCOUNTING_EMAIL_MISSING", "Önce Şirket bilgilerim sayfasına muhasebe e-posta adresini yazın.");
        }
        Instant now = clock.instant();
        Instant dayStart = now.atZone(ISTANBUL).toLocalDate().atStartOfDay(ISTANBUL).toInstant();
        // one customer at a time, so two quick taps cannot both pass the limit
        jdbc.query("SELECT pg_advisory_xact_lock(hashtext(?))", rs -> null, "accounting-send:" + userId);
        Integer today = jdbc.queryForObject("SELECT COUNT(*) FROM accounting_sends WHERE customer_id = ? AND sent_at >= ?",
                Integer.class, userId, Timestamp.from(dayStart));
        int count = today == null ? 0 : today;
        if (count >= DAILY_LIMIT) {
            throw new BusinessRuleException("ACCOUNTING_SEND_LIMIT", "Bugün en fazla 5 belge gönderebilirsiniz. Yarın tekrar deneyin.");
        }
        jdbc.update("INSERT INTO accounting_sends (id, customer_id, order_id, sent_at) VALUES (?, ?, ?, ?)",
                UUID.randomUUID(), userId, orderId, Timestamp.from(now));
        OrderPaidEvent e = orderService.paidEvent(order, items.findByOrderId(orderId));
        // D129 special requests can hold health data: never to the accounting address. s5-kurumsal-3: the guest names per room
        // stay, accounting books the stay per colleague, and the order's cost code goes along.
        if (e.getItems() != null) e.setItems(e.getItems().stream().map(i -> i.withSpecialRequest(null, i.otherGuests())).toList());
        e.setCostCode(order.getCostCode());
        e.setEventType(EVENT_TYPE);
        e.setRecipientEmail(to);
        publisher.publishOrderPaid(e);
        return new SendResult(mask(to), count + 1, DAILY_LIMIT);
    }

    /** "mu***@firma.com": the screen confirms where it went without showing the whole address again. */
    static String mask(String email) {
        int at = email.indexOf('@');
        if (at <= 2) return email;
        return email.substring(0, 2) + "***" + email.substring(at);
    }
}
