package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.dto.AdminOrderResponse;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/** Admin order list (PACKAGE-ORDER-CONTRACT.md section 7). ADMIN only, the role comes from the gateway-verified header. */
@Service
public class AdminOrderService {

    private static final ZoneId ZONE = ZoneId.of("Europe/Istanbul");

    private final OrderRepository orderRepository;
    private final OrderItemRepository orderItemRepository;

    public AdminOrderService(OrderRepository orderRepository, OrderItemRepository orderItemRepository) {
        this.orderRepository = orderRepository;
        this.orderItemRepository = orderItemRepository;
    }

    @Transactional(readOnly = true)
    public AdminOrderResponse.Page list(String role, OrderStatus status, OrderItemVertical vertical, LocalDate from,
                                        LocalDate to, int page, int size) {
        return list(role, status, vertical, from, to, null, null, page, size);
    }

    /**
     * customerIds: comma separated user ids, at most 100 (PERSONA-FIXES-CONTRACT 5.6, search by customer name or
     * e-mail after the admin resolved the users). code: 8 hex characters, prefix of the order id over all pages.
     */
    @Transactional(readOnly = true)
    public AdminOrderResponse.Page list(String role, OrderStatus status, OrderItemVertical vertical, LocalDate from,
                                        LocalDate to, String customerIds, String code, int page, int size) {
        if (!"ADMIN".equals(role)) throw new AccessDeniedException("Administrator role required");
        List<UUID> customers = parseCustomerIds(customerIds);
        String prefix = parseCode(code);
        int p = Math.max(page, 0);
        int s = Math.min(Math.max(size, 1), 100);
        Specification<Order> spec = (root, query, cb) -> {
            List<Predicate> ps = new ArrayList<>();
            if (status != null) ps.add(cb.equal(root.get("status"), status));
            if (customers != null) ps.add(root.get("customerId").in(customers));
            if (prefix != null) ps.add(codeRange(root, cb, prefix));
            if (from != null) ps.add(cb.greaterThanOrEqualTo(root.get("createdAt"), from.atStartOfDay(ZONE).toInstant()));
            if (to != null) ps.add(cb.lessThan(root.get("createdAt"), to.plusDays(1).atStartOfDay(ZONE).toInstant()));
            if (vertical != null) {
                var sub = query.subquery(UUID.class);
                var i = sub.from(OrderItem.class);
                sub.select(i.get("orderId")).where(cb.equal(i.get("orderId"), root.get("id")), cb.equal(i.get("vertical"), vertical));
                ps.add(cb.exists(sub));
            }
            return cb.and(ps.toArray(new Predicate[0]));
        };
        var result = orderRepository.findAll(spec, PageRequest.of(p, s, Sort.by(Sort.Direction.DESC, "createdAt")));
        List<UUID> ids = result.getContent().stream().map(Order::getId).toList();
        Map<UUID, List<OrderItem>> items = ids.isEmpty() ? Map.of()
                : orderItemRepository.findByOrderIdIn(ids).stream().collect(Collectors.groupingBy(OrderItem::getOrderId));
        List<AdminOrderResponse> rows = result.getContent().stream()
                .map(o -> toRow(o, items.getOrDefault(o.getId(), List.of()))).toList();
        return new AdminOrderResponse.Page(rows, p, s, result.getTotalElements());
    }

    /**
     * 12.12: the orders whose id starts with the 8 hex characters, as a range on the primary key (uuid has no LIKE on
     * PostgreSQL). uuid order is byte order, so the ids with that prefix are exactly [prefix-0000..., prefix-ffff...].
     */
    static Predicate codeRange(jakarta.persistence.criteria.Root<Order> root, jakarta.persistence.criteria.CriteriaBuilder cb,
                               String prefix) {
        UUID first = UUID.fromString(prefix + "-0000-0000-0000-000000000000");
        UUID last = UUID.fromString(prefix + "-ffff-ffff-ffff-ffffffffffff");
        return cb.between(root.<UUID>get("id"), first, last);
    }

    /** null when absent; 400 (IllegalArgumentException) for more than 100 or a malformed id. */
    static List<UUID> parseCustomerIds(String raw) {
        if (raw == null || raw.isBlank()) return null;
        List<UUID> ids = new ArrayList<>();
        for (String part : raw.split(",")) {
            String p = part.trim();
            if (p.isEmpty()) continue;
            try {
                ids.add(UUID.fromString(p));
            } catch (IllegalArgumentException e) {
                throw new IllegalArgumentException("customerIds must be UUIDs");
            }
        }
        List<UUID> distinct = ids.stream().distinct().toList();
        if (distinct.size() > 100) throw new IllegalArgumentException("customerIds: at most 100 ids");
        return distinct;
    }

    /** null when absent; lower-case 8 hex characters, else 400. */
    static String parseCode(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String c = raw.trim().replaceFirst("^#", "").toLowerCase(java.util.Locale.ROOT);
        if (!c.matches("[0-9a-f]{8}")) throw new IllegalArgumentException("code must be 8 hex characters");
        return c;
    }

    static AdminOrderResponse toRow(Order o, List<OrderItem> items) {
        return new AdminOrderResponse(o.getId(), o.getCustomerId(), o.getStatus().name(), paymentState(o.getStatus(), items),
                o.getCurrency(), o.getTotalAmount(), o.getCreatedAt(),
                items.stream().map(i -> new AdminOrderResponse.Item(i.getId(), i.getVertical().name(), i.getDescription(),
                        i.getNetAmount() != null ? i.getNetAmount() : i.getSubtotal(), i.getPromoCode(),
                        i.getCancelOutcome(), i.getRefundAmount(), i.getFlightNumber(), i.getSeatNumber(),
                        i.getPassengerFirstName(), i.getPassengerLastName(), i.getPassengerIdentityType(),
                        i.getPassengerIdentityNumber(), i.getPassengerNationality(), i.getSupplierOrganizationId(),
                        i.getCancelledBy(), i.getCancelReason(), i.getCancelledAt())).toList());
    }

    static String paymentState(OrderStatus status, List<OrderItem> items) {
        if (status == OrderStatus.PENDING || status == OrderStatus.FAILED || status == OrderStatus.EXPIRED) return "UNPAID";
        long refunded = items.stream().filter(i -> "REFUND".equals(i.getCancelOutcome())).count();
        boolean anyOutcome = items.stream().anyMatch(i -> i.getCancelOutcome() != null);
        if (status == OrderStatus.CANCELLED && !anyOutcome) return "UNPAID";
        if (!items.isEmpty() && refunded == items.size()) return "REFUNDED";
        if (refunded > 0) return "PARTIALLY_REFUNDED";
        return "PAID";
    }
}
