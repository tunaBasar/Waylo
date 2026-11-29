package com.waylo.packagebookingservice.domain;

/** order_splits.status (SPLIT-BILL-CONTRACT.md section 2). Only OPEN is mutable, the other three are terminal. */
public enum SplitStatus {
    OPEN,
    COMPLETED,
    EXPIRED,
    CANCELLED
}
