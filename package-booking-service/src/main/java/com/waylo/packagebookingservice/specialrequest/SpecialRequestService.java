package com.waylo.packagebookingservice.specialrequest;

import com.waylo.packagebookingservice.client.AuthAccessClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.event.OutboxWriter;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.AuthenticationRequiredException;
import com.waylo.packagebookingservice.exception.AuthorizationUnavailableException;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.exception.ResourceNotFoundException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.tenant.TenantContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/** SPECIAL-REQUESTS-CONTRACT.md 2-4. Logs carry ids and codes only, never the text or the names. */
@Service
public class SpecialRequestService {

    private static final Logger log = LoggerFactory.getLogger(SpecialRequestService.class);
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final Set<OrderItemVertical> VERTICALS = Set.of(OrderItemVertical.HOTEL, OrderItemVertical.CAR, OrderItemVertical.BUS);

    private final SpecialRequestRepository requests;
    private final OrderRepository orders;
    private final OrderItemRepository items;
    private final AuthAccessClient authAccessClient;
    private final OutboxWriter outbox;
    private final Clock clock;

    public SpecialRequestService(SpecialRequestRepository requests, OrderRepository orders, OrderItemRepository items,
                                 AuthAccessClient authAccessClient, OutboxWriter outbox) {
        this.requests = requests;
        this.orders = orders;
        this.items = items;
        this.authAccessClient = authAccessClient;
        this.outbox = outbox;
        this.clock = Clock.systemUTC();
    }

    public record WriteRequest(String text, List<List<String>> guestNames) {}

    public record AnswerRequest(String decision, String note) {}

    /** Customer and company view of one row; description/startsAt/fulfillmentRef only in the company list. */
    public record View(UUID orderItemId, UUID orderId, UUID fulfillmentRef, String vertical, String description, String startsAt,
                       String text, List<List<String>> guestNames, String status, String answerNote, Instant answeredAt) {}

    /** Section 2: set, change or (both empty) delete the row of one item while the order waits for payment. */
    @Transactional
    public View write(UUID userId, UUID orderId, UUID itemId, WriteRequest body) {
        Order order = ownOrder(userId, orderId);
        if (order.getStatus() != OrderStatus.PENDING) {
            throw new BusinessRuleException("SPECIAL_REQUEST_CLOSED", "Special requests can be changed until the order is paid");
        }
        OrderItem item = items.findById(itemId).filter(i -> orderId.equals(i.getOrderId()))
                .orElseThrow(() -> new ResourceNotFoundException("OrderItem", "id", itemId));
        if (!VERTICALS.contains(item.getVertical())) {
            throw new BusinessRuleException("SPECIAL_REQUEST_NOT_SUPPORTED", "Special requests are for hotel, car and bus items");
        }
        String text = SpecialRequestRules.text(body == null ? null : body.text(), SpecialRequestRules.MAX_TEXT, "Special request");
        List<List<String>> names = item.getVertical() != OrderItemVertical.HOTEL || body == null ? null
                : SpecialRequestRules.guestNames(body.guestNames(), rooms(item), otherGuests(item));
        SpecialRequest row = requests.findById(itemId).orElse(null);
        if (text == null && names == null) {
            if (row != null) requests.delete(row);
            return null;
        }
        Instant now = Instant.now(clock);
        if (row == null) {
            row = new SpecialRequest();
            row.orderItemId = itemId;
            row.orderId = orderId;
            row.customerId = userId;
            row.supplierOrganizationId = item.getSupplierOrganizationId();
            row.vertical = item.getVertical().name();
            row.createdAt = now;
        } else if (row.editCount >= SpecialRequestRules.MAX_EDITS) {
            throw new BusinessRuleException("SPECIAL_REQUEST_LIMIT", "Too many changes to this special request");
        }
        row.text = text;
        row.guestNamesJson = names == null ? null : JSON.writeValueAsString(names);
        row.status = text == null ? null : SpecialRequest.Status.OPEN;
        row.editCount++;
        row.updatedAt = now;
        log.info("Special request saved: orderItemId={}, hasText={}, rooms={}", itemId, text != null, names == null ? 0 : names.size());
        return view(requests.save(row), null, false);
    }

    @Transactional(readOnly = true)
    public List<View> forCustomer(UUID userId, UUID orderId) {
        ownOrder(userId, orderId);
        return requests.findByOrderId(orderId).stream().filter(r -> r.erasedAt == null).map(r -> view(r, null, false)).toList();
    }

    @Transactional(readOnly = true)
    public List<View> forPartner(UUID userId, UUID organizationId, boolean openOnly) {
        requirePermission(userId, organizationId, "RESERVATION_READ");
        List<SpecialRequest> rows = requests.findForPartner(organizationId, openOnly, PageRequest.of(0, 500));
        Map<UUID, OrderItem> byId = items.findAllById(rows.stream().map(r -> r.orderItemId).toList()).stream()
                .collect(Collectors.toMap(OrderItem::getId, Function.identity()));
        return rows.stream().map(r -> view(r, byId.get(r.orderItemId), true)).toList();
    }

    /** Section 3: once, only while OPEN, only for a paid order. */
    @Transactional
    public View answer(UUID userId, UUID organizationId, UUID itemId, AnswerRequest body) {
        requirePermission(userId, organizationId, "RESERVATION_REDEEM");
        SpecialRequest row = requests.findById(itemId).filter(r -> organizationId.equals(r.supplierOrganizationId))
                .orElseThrow(() -> new ResourceNotFoundException("SpecialRequest", "orderItemId", itemId));
        Order order = orders.findById(row.orderId).orElseThrow(() -> new ResourceNotFoundException("Order", "id", row.orderId));
        if (row.status != SpecialRequest.Status.OPEN || order.getStatus() != OrderStatus.CONFIRMED || row.erasedAt != null) {
            throw new BusinessRuleException("SPECIAL_REQUEST_NOT_OPEN", "This special request cannot be answered");
        }
        String decision = body == null ? null : body.decision();
        if (!"ACCEPTED".equals(decision) && !"DECLINED".equals(decision)) {
            throw new BusinessRuleException(SpecialRequestRules.INVALID, "decision must be ACCEPTED or DECLINED");
        }
        row.status = SpecialRequest.Status.valueOf(decision);
        row.answerNote = SpecialRequestRules.text(body.note(), SpecialRequestRules.MAX_NOTE, "Note");
        row.answeredAt = Instant.now(clock);
        row.updatedAt = row.answeredAt;
        requests.save(row);
        OrderItem item = items.findById(itemId).orElse(null);
        new SpecialRequestAnsweredEvent(row.customerId, organizationId, row.orderId,
                item == null ? null : item.getDescription(), decision, row.answerNote).writeTo(outbox);
        log.info("Special request answered: orderItemId={}, decision={}", itemId, decision);
        return view(row, item, true);
    }

    /** ORDER_PAID mail lines (section 3): text and names by item id, erased rows left out. */
    @Transactional(readOnly = true)
    public Map<UUID, View> byItems(List<UUID> itemIds) {
        if (itemIds == null || itemIds.isEmpty()) return Map.of();
        return requests.findByOrderItemIdIn(itemIds).stream().filter(r -> r.erasedAt == null)
                .collect(Collectors.toMap(r -> r.orderItemId, r -> view(r, null, false)));
    }

    /** ORDER_PAID items (same order as {@code confirmed}) with the request text and further guest names added. */
    public List<com.waylo.packagebookingservice.event.OrderPaidEvent.Item> decorate(
            List<OrderItem> confirmed, List<com.waylo.packagebookingservice.event.OrderPaidEvent.Item> list) {
        Map<UUID, View> rows = byItems(confirmed.stream().map(OrderItem::getId).toList());
        if (rows.isEmpty()) return list;
        List<com.waylo.packagebookingservice.event.OrderPaidEvent.Item> out = new java.util.ArrayList<>(list);
        for (int i = 0; i < confirmed.size() && i < out.size(); i++) {
            View v = rows.get(confirmed.get(i).getId());
            if (v == null) continue;
            String guests = v.guestNames() == null ? null
                    : v.guestNames().stream().flatMap(List::stream).collect(Collectors.joining(", "));
            out.set(i, out.get(i).withSpecialRequest(v.text(), guests == null || guests.isEmpty() ? null : guests));
        }
        return out;
    }

    private Order ownOrder(UUID userId, UUID orderId) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        Order order = orders.findById(orderId).orElseThrow(() -> new ResourceNotFoundException("Order", "id", orderId));
        if (!userId.equals(order.getCustomerId())) throw new ResourceNotFoundException("Order", "id", orderId);
        return order;
    }

    private void requirePermission(UUID userId, UUID organizationId, String permission) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        AuthAccessClient.AccessDecision decision;
        try {
            decision = authAccessClient.check(userId, organizationId, permission);
        } catch (RuntimeException e) {
            log.warn("Authorization service unavailable for userId={}, permission={}", userId, permission);
            throw new AuthorizationUnavailableException("Authorization service unavailable");
        }
        if (decision == null || !decision.allowed()) {
            throw new AccessDeniedException("Not allowed to handle reservations of this organization");
        }
        TenantContext.authorizePartner(organizationId);
    }

    /** Rooms of a HOTEL item: entries of room_guests_json, else 1. */
    static int rooms(OrderItem item) {
        String json = item.getRoomGuestsJson();
        if (json == null || json.isBlank()) return 1;
        try {
            return Math.max(1, JSON.readTree(json).size());
        } catch (RuntimeException e) {
            return 1;
        }
    }

    /** The party minus the lead guest; at least one name per further room when the party is unknown. */
    static int otherGuests(OrderItem item) {
        int party = (item.getAdults() == null ? 0 : item.getAdults()) + (item.getChildrenCount() == null ? 0 : item.getChildrenCount());
        return party > 0 ? party - 1 : Math.max(rooms(item) * 4 - 1, 0);
    }

    static View view(SpecialRequest r, OrderItem item, boolean company) {
        List<List<String>> names = null;
        if (r.guestNamesJson != null) {
            try {
                names = JSON.readValue(r.guestNamesJson, new TypeReference<List<List<String>>>() {});
            } catch (RuntimeException e) {
                log.warn("Unreadable guest names of orderItemId={}", r.orderItemId);
            }
        }
        String startsAt = null;
        if (item != null) {
            startsAt = item.getCheckIn() != null ? item.getCheckIn().toString()
                    : item.getPickupAt() != null ? item.getPickupAt().toString() : null;
        }
        return new View(r.orderItemId, r.orderId, company && item != null ? item.getFulfillmentRef() : null, r.vertical,
                company && item != null ? item.getDescription() : null, startsAt, r.text, names,
                r.status == null ? null : r.status.name(), r.answerNote, r.answeredAt);
    }
}
