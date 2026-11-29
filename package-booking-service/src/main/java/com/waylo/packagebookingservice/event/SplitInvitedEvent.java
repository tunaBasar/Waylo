package com.waylo.packagebookingservice.event;

/** SPLIT_INVITED: the owner invited userId to pay shareId (amount) before deadlineAt. One event per participant. */
public class SplitInvitedEvent extends SplitEvent {
    public SplitInvitedEvent() { super("SPLIT_INVITED"); }
}
