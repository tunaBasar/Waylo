package com.waylo.packagebookingservice.event;

/** SPLIT_COMPLETED: every share paid, the order is confirmed; userIds = the owner and every participant. */
public class SplitCompletedEvent extends SplitEvent {
    public SplitCompletedEvent() { super("SPLIT_COMPLETED"); }
}
