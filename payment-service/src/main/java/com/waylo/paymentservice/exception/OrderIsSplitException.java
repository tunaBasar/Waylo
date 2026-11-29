package com.waylo.paymentservice.exception;

/**
 * 409 ORDER_IS_SPLIT: a whole-order payment on a split order (SPLIT-BILL-CONTRACT.md section 3). A subclass so confirm can
 * keep its local changes (the refused intent is CANCELLED) instead of rolling them back.
 */
public class OrderIsSplitException extends ConflictException {

    public OrderIsSplitException() {
        super("ORDER_IS_SPLIT", "Order is split, every participant pays their share");
    }
}
