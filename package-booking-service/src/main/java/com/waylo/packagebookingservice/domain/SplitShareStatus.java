package com.waylo.packagebookingservice.domain;

/** order_split_shares.status. INVITED -> ACCEPTED | DECLINED, DECLINED -> INVITED | ACCEPTED (reassign), ACCEPTED -> PAID, PAID -> REFUNDED. */
public enum SplitShareStatus {
    INVITED,
    ACCEPTED,
    DECLINED,
    PAID,
    REFUNDED
}
