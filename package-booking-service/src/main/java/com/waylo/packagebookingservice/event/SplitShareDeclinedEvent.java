package com.waylo.packagebookingservice.event;

/** SPLIT_SHARE_DECLINED: a participant declined shareId; userId = the owner, shares = [the declined share]. */
public class SplitShareDeclinedEvent extends SplitEvent {
    public SplitShareDeclinedEvent() { super("SPLIT_SHARE_DECLINED"); }
}
