package com.waylo.crmservice.event;

import java.util.UUID;

/** friend-events, token friendEvent. eventType FRIEND_REQUESTED | FRIEND_ACCEPTED. Never carries an e-mail address. */
public class FriendEvent extends BaseEvent {
    private UUID friendshipId;
    /** The customer who gets the notification (addressee for REQUESTED, requester for ACCEPTED). */
    private UUID recipientId;
    /** The other customer, shown as first name + last initial. */
    private UUID actorId;
    private String actorDisplayName;

    public FriendEvent() { super(); }

    public FriendEvent(String eventType, UUID friendshipId, UUID recipientId, UUID actorId, String actorDisplayName) {
        super(eventType, "crm-service");
        this.friendshipId = friendshipId;
        this.recipientId = recipientId;
        this.actorId = actorId;
        this.actorDisplayName = actorDisplayName;
    }

    public UUID getFriendshipId() { return friendshipId; }
    public void setFriendshipId(UUID v) { this.friendshipId = v; }
    public UUID getRecipientId() { return recipientId; }
    public void setRecipientId(UUID v) { this.recipientId = v; }
    public UUID getActorId() { return actorId; }
    public void setActorId(UUID v) { this.actorId = v; }
    public String getActorDisplayName() { return actorDisplayName; }
    public void setActorDisplayName(String v) { this.actorDisplayName = v; }
}
