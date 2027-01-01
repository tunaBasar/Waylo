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
    private static final Set<OrderItemVertical> VERTICALS = Set.of(OrderItemVertical.HOTEL, OrderItemVertical.CAR, OrderItemVertical.BUS, OrderItemVertical.TOUR);

    private final SpecialRequestRepository requests;
    private final OrderRepository orders;
    private final OrderItemRepository items;
    private final AuthAccessClient authAccessClient;
    private final OutboxWriter outbox;
    private final GuestNameChangeRepository nameChanges;
    private final Clock clock;

    public SpecialRequestService(SpecialRequestRepository requests, OrderRepository orders, OrderItemRepository items,
                                 AuthAccessClient authAccessClient, OutboxWriter outbox, GuestNameChangeRepository nameChanges) {
        this.requests = requests;
        this.orders = orders;
        this.items = items;
        this.authAccessClient = authAccessClient;
        this.outbox = outbox;
        this.nameChanges = nameChanges;
        this.clock = Clock.systemUTC();
    }

    /** leadFirstName/leadLastName: only for the change of a paid hotel item's names (section 4.1), ignored otherwise. */
    public record WriteRequest(String text, List<List<String>> guestNames, String leadFirstName, String leadLastName) {
        public WriteRequest(String text, List<List<String>> guestNames) { this(text, guestNames, null, null); }
    }

    public record AnswerRequest(String decision, String note) {}

    /** Customer and company view of one row; description/startsAt/fulfillmentRef only in the company list. */
    public record View(UUID orderItemId, UUID orderId, UUID fulfillmentRef, String vertical, String description, String startsAt,
                       String text, List<List<String>> guestNames, String status, String answerNote, Instant answeredAt,
                       Instant namesChangedAt, String assistance) {}

    static final int MAX_NAME_CHANGES = 5;
    private static final java.time.ZoneId ISTANBUL = java.time.ZoneId.of("Europe/Istanbul");

    /**
     * Section 2: set, change or (both empty) delete the row of one item while the order waits for payment. Section 4.1: a
     * paid HOTEL item's guest names (lead included) may change until the check-in day, free of charge; the text may not.
     */
    @Transactional
    public View write(UUID userId, UUID orderId, UUID itemId, WriteRequest body) {
        Order order = ownOrder(userId, orderId);
        OrderItem item = items.findById(itemId).filter(i -> orderId.equals(i.getOrderId()))
                .orElseThrow(() -> new ResourceNotFoundException("OrderItem", "id", itemId));
        if (order.getStatus() == OrderStatus.CONFIRMED && item.getVertical() == OrderItemVertical.HOTEL) {
            return changeNames(userId, order, item, body);
        }
        if (order.getStatus() != OrderStatus.PENDING) {
            throw new BusinessRuleException("SPECIAL_REQUEST_CLOSED", "Special requests can be changed until the order is paid");
        }
        if (!VERTICALS.contains(item.getVertical())) {
            throw new BusinessRuleException("SPECIAL_REQUEST_NOT_SUPPORTED", "Special requests are for hotel, car and bus items");
        }
        String text = SpecialRequestRules.text(body == null ? null : body.text(), SpecialRequestRules.MAX_TEXT, "Special request");
        List<List<String>> names = item.getVertical() != OrderItemVertical.HOTEL || body == null ? null
                : SpecialRequestRules.guestNames(body.guestNames(), roomLimits(item));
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

    /** Section 4.1: names of a paid hotel item, until the check-in day; logged, the hotel is told (old and new names). */
    private View changeNames(UUID userId, Order order, OrderItem item, WriteRequest body) {
        java.time.LocalDate today = java.time.LocalDate.now(clock.withZone(ISTANBUL));
        if (item.getCancelOutcome() != null || item.getCheckIn() == null || today.isAfter(item.getCheckIn())) {
            throw new BusinessRuleException("GUEST_NAMES_CLOSED", "Guest names can be changed until the check-in day");
        }
        SpecialRequest row = requests.findById(item.getId()).orElse(null);
        String oldText = row == null ? null : row.text;
        String newText = SpecialRequestRules.text(body == null ? null : body.text(), SpecialRequestRules.MAX_TEXT, "Special request");
        if (body != null && body.text() != null && !java.util.Objects.equals(oldText, newText)) {
            throw new BusinessRuleException("SPECIAL_REQUEST_CLOSED", "Special requests can be changed until the order is paid");
        }
        List<List<String>> names = SpecialRequestRules.guestNames(body == null ? null : body.guestNames(), roomLimits(item));
        String first = SpecialRequestRules.leadName(body == null ? null : body.leadFirstName());
        String last = SpecialRequestRules.leadName(body == null ? null : body.leadLastName());
        String oldLead = lead(item.getPassengerFirstName(), item.getPassengerLastName());
        String newLead = first == null && last == null ? oldLead
                : lead(first != null ? first : item.getPassengerFirstName(), last != null ? last : item.getPassengerLastName());
        List<List<String>> oldNames = row == null ? null : namesOf(row);
        String before = SpecialRequestRules.namesLine(oldLead, oldNames);
        String after = SpecialRequestRules.namesLine(newLead, names);
        if (java.util.Objects.equals(before, after)) return row == null ? null : view(row, null, false);
        if (nameChanges.findByOrderItemIdOrderByChangedAtDesc(item.getId()).size() >= MAX_NAME_CHANGES) {
            throw new BusinessRuleException("SPECIAL_REQUEST_LIMIT", "Too many changes to the guest names");
        }
        Instant now = Instant.now(clock);
        if (first != null || last != null) {
            item.setPassengerFirstName(first != null ? first : item.getPassengerFirstName());
            item.setPassengerLastName(last != null ? last : item.getPassengerLastName());
            items.save(item);
        }
        if (row == null) {
            row = new SpecialRequest();
            row.orderItemId = item.getId();
            row.orderId = order.getId();
            row.customerId = userId;
            row.supplierOrganizationId = item.getSupplierOrganizationId();
            row.vertical = item.getVertical().name();
            row.createdAt = now;
        }
        row.guestNamesJson = names == null ? null : JSON.writeValueAsString(names);
        row.namesChangedAt = now;
        row.updatedAt = now;
        requests.save(row);
        GuestNameChange c = new GuestNameChange();
        c.id = UUID.randomUUID();
        c.orderItemId = item.getId();
        c.supplierOrganizationId = item.getSupplierOrganizationId();
        c.changedBy = userId;
        c.changedAt = now;
        c.oldNames = before;
        c.newNames = after;
        nameChanges.save(c);
        new GuestNamesChangedEvent(item.getSupplierOrganizationId(), order.getId(), item.getDescription(),
                String.valueOf(item.getCheckIn()), before, after).writeTo(outbox);
        log.info("Guest names changed after payment: orderItemId={}", item.getId());
        return view(row, null, false);
    }

    private static String lead(String first, String last) {
        String s = ((first == null ? "" : first.strip()) + " " + (last == null ? "" : last.strip())).strip();
        return s.isEmpty() ? null : s;
    }

    private static List<List<String>> namesOf(SpecialRequest r) {
        if (r.guestNamesJson == null) return null;
        try {
            return JSON.readValue(r.guestNamesJson, new TypeReference<List<List<String>>>() {});
        } catch (RuntimeException e) {
            return null;
        }
    }

    @Transactional(readOnly = true)
    public List<View> forCustomer(UUID userId, UUID orderId) {
        ownOrder(userId, orderId);
        List<OrderItem> orderItems = items.findByOrderId(orderId);
        Map<UUID, OrderItem> byId = orderItems.stream().collect(Collectors.toMap(OrderItem::getId, Function.identity(), (a, b) -> a));
        List<View> out = new java.util.ArrayList<>(requests.findByOrderId(orderId).stream().filter(r -> r.erasedAt == null)
                .map(r -> view(r, byId.get(r.orderItemId), false)).toList());
        // 1c: a bus item with "Engelli yolcu" seats but no written request still shows the line
        for (OrderItem i : orderItems) {
            String a = assistance(i);
            if (a != null && out.stream().noneMatch(v -> v.orderItemId().equals(i.getId()))) {
                out.add(new View(i.getId(), orderId, null, i.getVertical().name(), null, null, null, null, null, null, null, null, a));
            }
        }
        return out;
    }

    /**
     * 1c (y2 persona, 01.01.2027): "Engelli yolcu: koltuk 5, 7" from the bus passengers of the item (the tick of the
     * passenger form, BUS-COMPLIANCE 3), null when no seat has it or for other verticals.
     */
    static String assistance(OrderItem i) {
        if (i == null || i.getVertical() != OrderItemVertical.BUS || i.getBusPassengersJson() == null) return null;
        try {
            List<String> seats = new java.util.ArrayList<>();
            for (tools.jackson.databind.JsonNode p : JSON.readTree(i.getBusPassengersJson())) {
                if (p.path("disabled").asBoolean(false)) seats.add(p.path("seat").asString(""));
            }
            return seats.isEmpty() ? null : "Engelli yolcu: koltuk " + String.join(", ", seats);
        } catch (RuntimeException e) {
            return null;
        }
    }

    @Transactional(readOnly = true)
    public List<View> forPartner(UUID userId, UUID organizationId, boolean openOnly) {
        com.waylo.packagebookingservice.client.HotelScope scope = requirePermission(userId, organizationId, "RESERVATION_READ");
        // D148: a hotel employee reads the requests of his hotel only
        List<SpecialRequest> rows = requests.findForPartner(organizationId, openOnly, scope.all(), scope.queryHotels(), PageRequest.of(0, 500));
        Map<UUID, OrderItem> byId = items.findAllById(rows.stream().map(r -> r.orderItemId).toList()).stream()
                .collect(Collectors.toMap(OrderItem::getId, Function.identity()));
        // D138: a cancelled item waits for no answer, so it is not in "Yanıt bekleyenler"
        return rows.stream().filter(r -> !openOnly || !cancelled(byId.get(r.orderItemId)))
                .map(r -> view(r, byId.get(r.orderItemId), true)).toList();
    }

    static boolean cancelled(OrderItem item) {
        return item != null && item.getCancelledAt() != null;
    }

    /**
     * D138: on a date change the request and guest names of the old item go to the new item while the new order waits for
     * payment, as a draft the customer sees and may change before paying. An existing row of the new item is kept; names that
     * do not fit the new rooms are left out.
     */
    @Transactional
    public void carryOver(UUID oldItemId, OrderItem newItem, OrderStatus newOrderStatus) {
        if (newItem == null || newOrderStatus != OrderStatus.PENDING || requests.existsById(newItem.getId())) return;
        SpecialRequest old = requests.findById(oldItemId).filter(r -> r.erasedAt == null).orElse(null);
        if (old == null || (old.text == null && old.guestNamesJson == null)) return;
        String names = null;
        if (old.guestNamesJson != null && newItem.getVertical() == OrderItemVertical.HOTEL) {
            try {
                names = JSON.writeValueAsString(SpecialRequestRules.guestNames(
                        JSON.readValue(old.guestNamesJson, new TypeReference<List<List<String>>>() {}), roomLimits(newItem)));
            } catch (RuntimeException e) {
                log.info("Guest names not carried over (rooms differ): orderItemId={}", newItem.getId());
            }
        }
        if (old.text == null && names == null) return;
        Instant now = Instant.now(clock);
        SpecialRequest row = new SpecialRequest();
        row.orderItemId = newItem.getId();
        row.orderId = newItem.getOrderId();
        row.customerId = old.customerId;
        row.supplierOrganizationId = newItem.getSupplierOrganizationId();
        row.vertical = newItem.getVertical().name();
        row.createdAt = now;
        row.updatedAt = now;
        row.text = old.text;
        row.guestNamesJson = names;
        row.status = old.text == null ? null : SpecialRequest.Status.OPEN;
        requests.save(row);
        log.info("Special request carried over: from orderItemId={} to orderItemId={}", oldItemId, newItem.getId());
    }

    /** Section 3: once, only while OPEN, only for a paid order. */
    @Transactional
    public View answer(UUID userId, UUID organizationId, UUID itemId, AnswerRequest body) {
        com.waylo.packagebookingservice.client.HotelScope scope = requirePermission(userId, organizationId, "RESERVATION_REDEEM");
        SpecialRequest row = requests.findById(itemId).filter(r -> organizationId.equals(r.supplierOrganizationId))
                .orElseThrow(() -> new ResourceNotFoundException("SpecialRequest", "orderItemId", itemId));
        if (!scope.all() && !scope.covers(items.findById(itemId).map(OrderItem::getHotelId).orElse(null))) {
            // D148: another hotel of the chain looks like an unknown row
            throw new ResourceNotFoundException("SpecialRequest", "orderItemId", itemId);
        }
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
        SpecialRequestAnsweredEvent answered = new SpecialRequestAnsweredEvent(row.customerId, organizationId, row.orderId,
                item == null ? null : item.getDescription(), decision, row.answerNote);
        if (item != null && "DECLINED".equals(decision) && item.getCancelOutcome() == null) { // z7 (D139): what he can do now
            answered.setVertical(item.getVertical().name());
            answered.setFreeCancelUntil(com.waylo.packagebookingservice.service.CancelFacts.freeUntil(item));
            answered.setPaidAmount(item.getNetAmount() != null ? item.getNetAmount() : item.getSubtotal());
            answered.setCurrency(item.getCurrency());
        }
        answered.writeTo(outbox);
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
        List<com.waylo.packagebookingservice.event.OrderPaidEvent.Item> out = new java.util.ArrayList<>(list);
        for (int i = 0; i < confirmed.size() && i < out.size(); i++) {
            View v = rows.get(confirmed.get(i).getId());
            String assist = assistance(confirmed.get(i));
            if (v == null && assist == null) continue;
            ConfirmedLead lead = new ConfirmedLead(confirmed.get(i));
            String guests = v == null || v.guestNames() == null ? null : SpecialRequestRules.namesLine(lead.name, v.guestNames());
            String text = v == null ? null : v.text();
            String joined = assist == null ? text : text == null ? assist + "." : assist + ". " + text;
            out.set(i, out.get(i).withSpecialRequest(joined, guests));
        }
        return out;
    }

    private Order ownOrder(UUID userId, UUID orderId) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        Order order = orders.findById(orderId).orElseThrow(() -> new ResourceNotFoundException("Order", "id", orderId));
        if (!userId.equals(order.getCustomerId())) throw new ResourceNotFoundException("Order", "id", orderId);
        return order;
    }

    private com.waylo.packagebookingservice.client.HotelScope requirePermission(UUID userId, UUID organizationId, String permission) {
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
        return com.waylo.packagebookingservice.client.HotelScope.of(decision);
    }

    private record ConfirmedLead(String name) {
        ConfirmedLead(OrderItem i) { this(lead(i.getPassengerFirstName(), i.getPassengerLastName())); }
    }

    /**
     * Per room the most further names (section 4): room 1 its party minus the lead guest, the others their party. Rooms from
     * room_guests_json ([{adults, childrenAges}] or [{adults, children}]); without it one room with the item's party
     * (at most 19 names when even that is unknown).
     */
    static int[] roomLimits(OrderItem item) {
        String json = item.getRoomGuestsJson();
        if (json != null && !json.isBlank()) {
            try {
                tools.jackson.databind.JsonNode arr = JSON.readTree(json);
                if (arr.isArray() && arr.size() > 0) {
                    int[] out = new int[arr.size()];
                    for (int k = 0; k < arr.size(); k++) {
                        tools.jackson.databind.JsonNode r = arr.get(k);
                        int kids = r.has("childrenAges") && r.get("childrenAges").isArray() ? r.get("childrenAges").size()
                                : r.path("children").asInt(0);
                        out[k] = Math.max(0, r.path("adults").asInt(0) + kids - (k == 0 ? 1 : 0));
                    }
                    return out;
                }
            } catch (RuntimeException e) {
                // fall through to the item's party
            }
        }
        int party = (item.getAdults() == null ? 0 : item.getAdults()) + (item.getChildrenCount() == null ? 0 : item.getChildrenCount());
        return new int[] {party > 0 ? party - 1 : 19};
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
                r.status == null || (r.status == SpecialRequest.Status.OPEN && cancelled(item)) ? null : r.status.name(), r.answerNote, r.answeredAt, r.namesChangedAt, assistance(item));
    }
}
