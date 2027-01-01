package com.waylo.crmservice.controller;

import com.waylo.crmservice.domain.SupportCase;
import com.waylo.crmservice.repository.SupportCaseRepository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * KVKK erase of tour lists (package-booking TourPassengerEraseJob, hog 01.01.2027): for the given orders, whether a
 * support case was ever opened and whether one is still open (not CLOSED). Orders without a case are not listed.
 * Services only (/internal, CrmAccessFilter), no text or person data.
 */
@RestController
public class SupportCaseOrdersController {

    static final int MAX_ORDERS = 500;
    private final SupportCaseRepository cases;

    public SupportCaseOrdersController(SupportCaseRepository cases) {
        this.cases = cases;
    }

    public record OrderCases(UUID orderId, boolean open) {}

    @GetMapping("/internal/support-cases/by-orders")
    @Transactional(readOnly = true)
    public List<OrderCases> byOrders(@RequestParam List<UUID> orderIds) {
        if (orderIds.isEmpty()) return List.of();
        if (orderIds.size() > MAX_ORDERS) throw new IllegalArgumentException("At most " + MAX_ORDERS + " orders");
        Map<UUID, Boolean> open = new LinkedHashMap<>();
        for (SupportCase c : cases.findByOrderIdIn(orderIds)) {
            open.merge(c.getOrderId(), c.getStatus() != SupportCase.Status.CLOSED, Boolean::logicalOr);
        }
        return open.entrySet().stream().map(e -> new OrderCases(e.getKey(), e.getValue())).toList();
    }
}
