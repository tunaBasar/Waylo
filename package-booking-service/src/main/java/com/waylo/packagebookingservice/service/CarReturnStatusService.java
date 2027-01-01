package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.AuthAccessClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.AuthenticationRequiredException;
import com.waylo.packagebookingservice.exception.AuthorizationUnavailableException;
import com.waylo.packagebookingservice.exception.ResourceNotFoundException;
import com.waylo.packagebookingservice.repository.CarReturnItemRepository;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.tenant.TenantContext;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** DECISIONS-3112 1.4 to 1.7: where the money of a picked up car item stands, for the company and the customer. */
@Service
public class CarReturnStatusService {

    /**
     * HELD_UNTIL_RETURN "Araç dönünce açılır", RELEASING "Para açılıyor" (return recorded, payment not reached yet),
     * RELEASED. Items scanned before the change are not listed (their money opened at the scan).
     */
    public enum MoneyState { HELD_UNTIL_RETURN, RELEASING, RELEASED, REFUNDED, CANCELLED }

    public record CarMoney(UUID orderItemId, UUID orderId, UUID rentalId, Instant pickedUpAt, Instant returnRecordedAt,
                           Instant returnReleasedAt, MoneyState state) {
        static CarMoney of(OrderItem i) {
            return new CarMoney(i.getId(), i.getOrderId(), i.getFulfillmentRef(), i.getPickedUpAt(), i.getReturnRecordedAt(),
                    i.getReturnReleasedAt(), moneyState(i));
        }
    }

    static MoneyState moneyState(OrderItem i) {
        if (i.getCancelOutcome() != null) return MoneyState.CANCELLED;
        if (i.getReturnReleasedAt() != null) return MoneyState.RELEASED;
        if (i.getReturnReleaseBlocked() != null) return MoneyState.REFUNDED; // payment's final answer: not released (staff refund)
        if (i.getReturnRecordedAt() != null) return MoneyState.RELEASING;
        return MoneyState.HELD_UNTIL_RETURN;
    }

    private final CarReturnItemRepository carItems;
    private final OrderItemRepository items;
    private final OrderRepository orders;
    private final AuthAccessClient access;

    public CarReturnStatusService(CarReturnItemRepository carItems, OrderItemRepository items, OrderRepository orders,
                                  AuthAccessClient access) {
        this.carItems = carItems;
        this.items = items;
        this.orders = orders;
        this.access = access;
    }

    @Transactional(readOnly = true)
    public List<CarMoney> forSupplier(UUID userId, UUID orgId) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        AuthAccessClient.AccessDecision d;
        try {
            d = access.check(userId, orgId, "RESERVATION_READ");
        } catch (RuntimeException e) {
            throw new AuthorizationUnavailableException("Authorization service unavailable");
        }
        if (d == null || !d.allowed()) throw new AccessDeniedException("Not allowed to read reservations of this organization");
        TenantContext.authorizePartner(orgId);
        return carItems.findPickedUpForSupplier(orgId).stream().map(CarMoney::of).toList();
    }

    /** D134: the dispute case file finds the rental of the disputed car item. Role checked by the controller. */
    @Transactional(readOnly = true)
    public List<CarMoney> forAdmin(UUID orderId) {
        orders.findById(orderId).orElseThrow(() -> new ResourceNotFoundException("Order", "id", orderId));
        return items.findByOrderId(orderId).stream()
                .filter(i -> i.getVertical() == OrderItemVertical.CAR && i.getPickedUpAt() != null)
                .map(CarMoney::of).toList();
    }

    @Transactional(readOnly = true)
    public List<CarMoney> forCustomer(UUID userId, UUID orderId) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        Order order = orders.findById(orderId).orElseThrow(() -> new ResourceNotFoundException("Order", "id", orderId));
        if (!userId.equals(order.getCustomerId())) throw new ResourceNotFoundException("Order", "id", orderId);
        return items.findByOrderId(orderId).stream()
                .filter(i -> i.getVertical() == OrderItemVertical.CAR && i.getPickedUpAt() != null)
                .map(CarMoney::of).toList();
    }
}
