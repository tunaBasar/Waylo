package com.waylo.packagebookingservice.event;

/**
 * SPLIT_EXPIRED: the deadline passed before every share was paid. The order is cancelled, holds released and every paid
 * share refunded in full (shares[].refundAmount, payerId = who gets the money back). userIds = owner and participants.
 */
public class SplitExpiredEvent extends SplitEvent {
    public SplitExpiredEvent() { super("SPLIT_EXPIRED"); }
}
