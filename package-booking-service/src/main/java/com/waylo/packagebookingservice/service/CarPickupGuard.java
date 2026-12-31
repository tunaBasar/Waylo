package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.exception.BusinessRuleException;

import java.util.Collection;
import java.util.List;

/**
 * DECISIONS-3112 1.2: a picked up car (scanned, escrow still HELD until the return) can no longer be cancelled through any
 * cancel path. Until the change the released escrow refused such a cancel, now every path asks this guard itself.
 * Waylo's own staff refund in payment-service is not a cancel path and stays possible.
 */
public final class CarPickupGuard {

    public static final String CODE = "RENTAL_PICKED_UP";
    public static final String TEXT = "Araç teslim alındı, kiralama iptal edilemez.";

    private CarPickupGuard() { }

    public static boolean pickedUp(OrderItem item) {
        return item != null && item.getVertical() == OrderItemVertical.CAR && item.getPickedUpAt() != null;
    }

    public static boolean anyPickedUp(Collection<OrderItem> items) {
        return items != null && items.stream().anyMatch(CarPickupGuard::pickedUp);
    }

    /** 422 RENTAL_PICKED_UP when one of the items is a picked up car. */
    public static void requireNotPickedUp(Collection<OrderItem> items) {
        if (anyPickedUp(items)) throw new BusinessRuleException(CODE, TEXT);
    }

    /**
     * For a cancel that moves money: takes the same row locks as the QR scan (each car item's voucher, then the item, in item
     * id order) and reads the pickup from the locked row, so a scan and a cancel at the same moment meet on one lock. The
     * caller's transaction keeps the locks until the remote escrow cancel is done and the item is marked; the scan then sees
     * the voided voucher. Must run inside a read-write transaction.
     */
    public static void lockAndRequireNotPickedUp(com.waylo.packagebookingservice.repository.OrderItemRepository repo,
                                                 Collection<OrderItem> items) {
        requireNotPickedUp(items);
        if (items == null) return;
        List<OrderItem> cars = items.stream().filter(i -> i.getVertical() == OrderItemVertical.CAR)
                .sorted(java.util.Comparator.comparing(OrderItem::getId)).toList();
        for (OrderItem car : cars) {
            repo.lockVoucherOfItem(car.getId());
            repo.lockItem(car.getId());
            Integer flag = repo.pickedUpFlag(car.getId());
            if (flag != null && flag == 1) throw new BusinessRuleException(CODE, TEXT);
        }
    }
}
