package com.waylo.crmservice.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class FriendDtos {
    private FriendDtos() {}

    public record FriendRequestBody(@NotBlank @Email @Size(max = 254) String email) {}

    public record FriendResponse(UUID userId, String displayName) {}

    public record RequestItem(UUID id, String displayName, Instant createdAt) {}

    public record RequestsResponse(List<RequestItem> incoming, List<RequestItem> outgoing) {}

    public record RequestAccepted(String message) {}

    public record CheckResponse(boolean allFriends, List<UUID> notFriends) {}
}
