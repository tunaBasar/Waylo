package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.Customer;
import com.waylo.crmservice.domain.Friendship;
import com.waylo.crmservice.dto.FriendDtos.CheckResponse;
import com.waylo.crmservice.dto.FriendDtos.FriendResponse;
import com.waylo.crmservice.dto.FriendDtos.RequestItem;
import com.waylo.crmservice.dto.FriendDtos.RequestsResponse;
import com.waylo.crmservice.event.FriendEvent;
import com.waylo.crmservice.event.OutboxWriter;
import com.waylo.crmservice.exception.RateLimitException;
import com.waylo.crmservice.exception.ResourceNotFoundException;
import com.waylo.crmservice.repository.CustomerRepository;
import com.waylo.crmservice.repository.FriendshipRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Split-bill friends. Own data only; other users are shown as "first name + last initial", never with an e-mail. */
@Service
public class FriendService {

    static final String TOPIC = "friend-events";
    static final Duration RE_REQUEST_AFTER = Duration.ofDays(7);
    static final int REQUEST_LIMIT = 30;
    static final Duration REQUEST_WINDOW = Duration.ofHours(24);

    private final FriendshipRepository friendships;
    private final CustomerRepository customers;
    private final OutboxWriter outbox;

    public FriendService(FriendshipRepository friendships, CustomerRepository customers, OutboxWriter outbox) {
        this.friendships = friendships;
        this.customers = customers;
        this.outbox = outbox;
    }

    /** "Ece Kaya" -> "Ece K."; a missing last name gives just the first name. */
    public static String displayName(Customer c) {
        String first = c.getFirstName() == null ? "" : c.getFirstName().trim();
        String last = c.getLastName() == null ? "" : c.getLastName().trim();
        if (last.isEmpty()) return first;
        if (first.isEmpty()) return last.substring(0, last.offsetByCodePoints(0, 1)) + ".";
        return first + " " + last.substring(0, last.offsetByCodePoints(0, 1)) + ".";
    }

    /** Always completes silently: the caller cannot tell whether the e-mail belongs to an account. */
    @Transactional
    public void request(UUID me, String email) {
        if (email == null || email.isBlank()) return;
        if (friendships.countByRequesterIdAndCreatedAtAfter(me, Instant.now().minus(REQUEST_WINDOW)) >= REQUEST_LIMIT) {
            throw new RateLimitException("FRIEND_REQUEST_LIMIT", "Too many friend requests, try again later");
        }
        Customer target = customers.findByEmailIgnoreCase(email.trim()).orElse(null);
        Customer self = customers.findById(me).orElse(null);
        if (target == null || self == null || !target.isActive() || target.getId().equals(me)) return;
        Instant now = Instant.now();
        Friendship existing = friendships.findPair(me, target.getId()).orElse(null);
        if (existing == null) {
            UUID id = UUID.randomUUID();
            if (friendships.insertIfAbsent(id, me, target.getId()) == 1) emit("FRIEND_REQUESTED", id, target.getId(), self);
            return;
        }
        if (existing.getStatus() == Friendship.Status.DECLINED && existing.getRespondedAt() != null
                && existing.getRespondedAt().isBefore(now.minus(RE_REQUEST_AFTER))) {
            existing.reopen(me, target.getId(), now);
            friendships.save(existing);
            emit("FRIEND_REQUESTED", existing.getId(), target.getId(), self);
        }
    }

    @Transactional(readOnly = true)
    public List<FriendResponse> friends(UUID me) {
        List<Friendship> rows = friendships.findAccepted(me);
        Map<UUID, String> names = names(rows.stream().map(f -> f.otherSide(me)).toList());
        List<FriendResponse> out = new ArrayList<>();
        for (Friendship f : rows) {
            UUID other = f.otherSide(me);
            out.add(new FriendResponse(other, names.getOrDefault(other, "")));
        }
        out.sort((a, b) -> a.displayName().compareToIgnoreCase(b.displayName()));
        return out;
    }

    @Transactional(readOnly = true)
    public RequestsResponse requests(UUID me) {
        List<Friendship> in = friendships.findByAddresseeIdAndStatusOrderByCreatedAtDesc(me, Friendship.Status.PENDING);
        List<Friendship> out = friendships.findByRequesterIdAndStatusOrderByCreatedAtDesc(me, Friendship.Status.PENDING);
        List<UUID> ids = new ArrayList<>();
        in.forEach(f -> ids.add(f.getRequesterId()));
        out.forEach(f -> ids.add(f.getAddresseeId()));
        Map<UUID, String> names = names(ids);
        return new RequestsResponse(
                in.stream().map(f -> new RequestItem(f.getId(), names.getOrDefault(f.getRequesterId(), ""), f.getCreatedAt())).toList(),
                out.stream().map(f -> new RequestItem(f.getId(), names.getOrDefault(f.getAddresseeId(), ""), f.getCreatedAt())).toList());
    }

    @Transactional
    public void accept(UUID me, UUID requestId) {
        Friendship f = pendingForAddressee(me, requestId);
        f.respond(Friendship.Status.ACCEPTED, Instant.now());
        friendships.save(f);
        Customer self = customers.findById(me).orElse(null);
        if (self != null) emit("FRIEND_ACCEPTED", f.getId(), f.getRequesterId(), self);
    }

    @Transactional
    public void decline(UUID me, UUID requestId) {
        Friendship f = pendingForAddressee(me, requestId);
        f.respond(Friendship.Status.DECLINED, Instant.now());
        friendships.save(f);
    }

    /** Either side may remove an accepted friendship (the row is deleted, so a new request is possible at once). */
    @Transactional
    public void remove(UUID me, UUID otherUserId) {
        Friendship f = friendships.findPair(me, otherUserId)
                .filter(x -> x.getStatus() == Friendship.Status.ACCEPTED)
                .orElseThrow(() -> new ResourceNotFoundException("Friend", "userId", otherUserId));
        friendships.delete(f);
    }

    @Transactional(readOnly = true)
    public CheckResponse check(UUID userId, Collection<UUID> others) {
        Set<UUID> wanted = new HashSet<>(others);
        wanted.remove(userId);
        Set<UUID> friends = new HashSet<>();
        if (!wanted.isEmpty()) {
            for (Friendship f : friendships.findAcceptedWith(userId, wanted)) friends.add(f.otherSide(userId));
        }
        List<UUID> not = new ArrayList<>();
        for (UUID o : others) if (!friends.contains(o) && !not.contains(o)) not.add(o);
        return new CheckResponse(not.isEmpty(), not);
    }

    @Transactional(readOnly = true)
    public Map<UUID, String> displayNames(Collection<UUID> ids) {
        return names(ids);
    }

    private Map<UUID, String> names(Collection<UUID> ids) {
        Map<UUID, String> out = new LinkedHashMap<>();
        if (ids.isEmpty()) return out;
        for (Customer c : customers.findAllById(new HashSet<>(ids))) out.put(c.getId(), displayName(c));
        return out;
    }

    private Friendship pendingForAddressee(UUID me, UUID requestId) {
        Friendship f = friendships.findById(requestId)
                .filter(x -> x.getAddresseeId().equals(me) && x.getStatus() == Friendship.Status.PENDING)
                .orElseThrow(() -> new ResourceNotFoundException("Friend request", "id", requestId));
        return f;
    }

    private void emit(String type, UUID friendshipId, UUID recipient, Customer actor) {
        outbox.write("FRIENDSHIP", friendshipId.toString(), TOPIC, recipient.toString(),
                new FriendEvent(type, friendshipId, recipient, actor.getId(), displayName(actor)));
    }
}
