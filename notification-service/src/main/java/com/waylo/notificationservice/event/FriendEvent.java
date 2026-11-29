package com.waylo.notificationservice.event;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.UUID;

/** friend-events (crm-service outbox, token friendEvent): FRIEND_REQUESTED | FRIEND_ACCEPTED. */
@JsonIgnoreProperties(ignoreUnknown = true)
public class FriendEvent extends BaseEvent {
    private UUID friendshipId;
    private UUID recipientId;
    private UUID actorId;
    private String actorDisplayName;

    public FriendEvent() { super(); }

    public UUID getFriendshipId() { return friendshipId; }
    public void setFriendshipId(UUID v) { this.friendshipId = v; }
    public UUID getRecipientId() { return recipientId; }
    public void setRecipientId(UUID v) { this.recipientId = v; }
    public UUID getActorId() { return actorId; }
    public void setActorId(UUID v) { this.actorId = v; }
    public String getActorDisplayName() { return actorDisplayName; }
    public void setActorDisplayName(String v) { this.actorDisplayName = v; }
}
