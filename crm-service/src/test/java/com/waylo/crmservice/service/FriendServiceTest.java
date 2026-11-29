package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.Customer;
import com.waylo.crmservice.domain.Friendship;
import com.waylo.crmservice.dto.FriendDtos.CheckResponse;
import com.waylo.crmservice.dto.FriendDtos.RequestsResponse;
import com.waylo.crmservice.event.FriendEvent;
import com.waylo.crmservice.event.OutboxWriter;
import com.waylo.crmservice.exception.ResourceNotFoundException;
import com.waylo.crmservice.repository.CustomerRepository;
import com.waylo.crmservice.repository.FriendshipRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class FriendServiceTest {

    private final FriendshipRepository friendships = mock(FriendshipRepository.class);
    private final CustomerRepository customers = mock(CustomerRepository.class);
    private final OutboxWriter outbox = mock(OutboxWriter.class);
    private final FriendService service = new FriendService(friendships, customers, outbox);

    private final Customer me = customer("Ali", "Yilmaz", "ali@example.test");
    private final Customer ece = customer("Ece", "Kaya", "ece@example.test");

    private static Customer customer(String first, String last, String email) {
        Customer c = new Customer();
        c.setId(UUID.randomUUID());
        c.setFirstName(first);
        c.setLastName(last);
        c.setEmail(email);
        return c;
    }

    @Test
    void displayName_firstNamePlusLastInitial() {
        assertThat(FriendService.displayName(ece)).isEqualTo("Ece K.");
        assertThat(FriendService.displayName(customer("Ece", "", "x@y.z"))).isEqualTo("Ece");
    }

    @Test
    void request_unknownEmail_doesNothing() {
        when(customers.findByEmailIgnoreCase(anyString())).thenReturn(Optional.empty());
        when(customers.findById(me.getId())).thenReturn(Optional.of(me));

        service.request(me.getId(), "nobody@example.test");

        verifyNoInteractions(outbox);
        verify(friendships, never()).insertIfAbsent(any(), any(), any());
    }

    @Test
    void request_atDailyLimit_throwsFriendRequestLimit_forKnownAndUnknownEmail() {
        when(friendships.countByRequesterIdAndCreatedAtAfter(eq(me.getId()), any())).thenReturn(30L);

        assertThatThrownBy(() -> service.request(me.getId(), "ece@example.test"))
                .isInstanceOf(com.waylo.crmservice.exception.RateLimitException.class)
                .extracting(e -> ((com.waylo.crmservice.exception.RateLimitException) e).getCode())
                .isEqualTo("FRIEND_REQUEST_LIMIT");
        assertThatThrownBy(() -> service.request(me.getId(), "nobody@example.test"))
                .isInstanceOf(com.waylo.crmservice.exception.RateLimitException.class);
        verifyNoInteractions(outbox);
        verify(friendships, never()).insertIfAbsent(any(), any(), any());
    }

    @Test
    void request_belowDailyLimit_stillWorks() {
        when(friendships.countByRequesterIdAndCreatedAtAfter(eq(me.getId()), any())).thenReturn(29L);
        when(customers.findByEmailIgnoreCase(anyString())).thenReturn(Optional.empty());
        when(customers.findById(me.getId())).thenReturn(Optional.of(me));

        service.request(me.getId(), "nobody@example.test");

        verifyNoInteractions(outbox);
    }

    @Test
    void request_ownEmail_doesNothing() {
        when(customers.findByEmailIgnoreCase(anyString())).thenReturn(Optional.of(me));
        when(customers.findById(me.getId())).thenReturn(Optional.of(me));

        service.request(me.getId(), "ali@example.test");

        verifyNoInteractions(outbox);
    }

    @Test
    void request_knownEmail_insertsPendingAndPublishesWithoutEmail() {
        when(customers.findByEmailIgnoreCase("ece@example.test")).thenReturn(Optional.of(ece));
        when(customers.findById(me.getId())).thenReturn(Optional.of(me));
        when(friendships.findPair(me.getId(), ece.getId())).thenReturn(Optional.empty());
        when(friendships.insertIfAbsent(any(), eq(me.getId()), eq(ece.getId()))).thenReturn(1);

        service.request(me.getId(), " ece@example.test ");

        ArgumentCaptor<Object> ev = ArgumentCaptor.forClass(Object.class);
        verify(outbox).write(eq("FRIENDSHIP"), anyString(), eq("friend-events"), eq(ece.getId().toString()), ev.capture());
        FriendEvent e = (FriendEvent) ev.getValue();
        assertThat(e.getEventType()).isEqualTo("FRIEND_REQUESTED");
        assertThat(e.getRecipientId()).isEqualTo(ece.getId());
        assertThat(e.getActorDisplayName()).isEqualTo("Ali Y.");
    }

    @Test
    void request_existingPendingOrAccepted_doesNothing() {
        when(customers.findByEmailIgnoreCase(anyString())).thenReturn(Optional.of(ece));
        when(customers.findById(me.getId())).thenReturn(Optional.of(me));
        when(friendships.findPair(me.getId(), ece.getId()))
                .thenReturn(Optional.of(new Friendship(UUID.randomUUID(), ece.getId(), me.getId(), Instant.now())));

        service.request(me.getId(), "ece@example.test");

        verifyNoInteractions(outbox);
        verify(friendships, never()).save(any());
    }

    @Test
    void request_recentlyDeclined_isBlocked_oldDeclined_isReopened() {
        when(customers.findByEmailIgnoreCase(anyString())).thenReturn(Optional.of(ece));
        when(customers.findById(me.getId())).thenReturn(Optional.of(me));
        Friendship recent = new Friendship(UUID.randomUUID(), ece.getId(), me.getId(), Instant.now());
        recent.respond(Friendship.Status.DECLINED, Instant.now().minusSeconds(3600));
        when(friendships.findPair(me.getId(), ece.getId())).thenReturn(Optional.of(recent));
        service.request(me.getId(), "ece@example.test");
        verifyNoInteractions(outbox);

        Friendship old = new Friendship(UUID.randomUUID(), ece.getId(), me.getId(), Instant.now());
        old.respond(Friendship.Status.DECLINED, Instant.now().minusSeconds(8L * 24 * 3600));
        when(friendships.findPair(me.getId(), ece.getId())).thenReturn(Optional.of(old));
        service.request(me.getId(), "ece@example.test");

        assertThat(old.getStatus()).isEqualTo(Friendship.Status.PENDING);
        assertThat(old.getRequesterId()).isEqualTo(me.getId());
        verify(outbox).write(eq("FRIENDSHIP"), anyString(), eq("friend-events"), anyString(), any());
    }

    @Test
    void accept_onlyAddresseeAndPublishesToRequester() {
        Friendship f = new Friendship(UUID.randomUUID(), ece.getId(), me.getId(), Instant.now());
        when(friendships.findById(f.getId())).thenReturn(Optional.of(f));
        when(customers.findById(me.getId())).thenReturn(Optional.of(me));

        assertThatThrownBy(() -> service.accept(ece.getId(), f.getId())).isInstanceOf(ResourceNotFoundException.class);
        service.accept(me.getId(), f.getId());

        assertThat(f.getStatus()).isEqualTo(Friendship.Status.ACCEPTED);
        ArgumentCaptor<Object> ev = ArgumentCaptor.forClass(Object.class);
        verify(outbox).write(eq("FRIENDSHIP"), anyString(), eq("friend-events"), eq(ece.getId().toString()), ev.capture());
        assertThat(((FriendEvent) ev.getValue()).getEventType()).isEqualTo("FRIEND_ACCEPTED");
    }

    @Test
    void decline_setsDeclined_noEvent() {
        Friendship f = new Friendship(UUID.randomUUID(), ece.getId(), me.getId(), Instant.now());
        when(friendships.findById(f.getId())).thenReturn(Optional.of(f));

        service.decline(me.getId(), f.getId());

        assertThat(f.getStatus()).isEqualTo(Friendship.Status.DECLINED);
        verifyNoInteractions(outbox);
    }

    @Test
    void requests_showDisplayNamesOnly() {
        Friendship in = new Friendship(UUID.randomUUID(), ece.getId(), me.getId(), Instant.now());
        when(friendships.findByAddresseeIdAndStatusOrderByCreatedAtDesc(me.getId(), Friendship.Status.PENDING)).thenReturn(List.of(in));
        when(friendships.findByRequesterIdAndStatusOrderByCreatedAtDesc(me.getId(), Friendship.Status.PENDING)).thenReturn(List.of());
        when(customers.findAllById(anyCollection())).thenReturn(List.of(ece));

        RequestsResponse r = service.requests(me.getId());

        assertThat(r.incoming()).singleElement().satisfies(i -> assertThat(i.displayName()).isEqualTo("Ece K."));
        assertThat(r.outgoing()).isEmpty();
        assertThat(r.toString()).doesNotContain("example.test");
    }

    @Test
    void remove_eitherSide_butNotUnknownOrPending() {
        Friendship accepted = new Friendship(UUID.randomUUID(), ece.getId(), me.getId(), Instant.now());
        accepted.respond(Friendship.Status.ACCEPTED, Instant.now());
        when(friendships.findPair(me.getId(), ece.getId())).thenReturn(Optional.of(accepted));
        service.remove(me.getId(), ece.getId());
        verify(friendships).delete(accepted);

        UUID stranger = UUID.randomUUID();
        when(friendships.findPair(me.getId(), stranger)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.remove(me.getId(), stranger)).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void check_reportsNonFriends() {
        UUID stranger = UUID.randomUUID();
        Friendship accepted = new Friendship(UUID.randomUUID(), ece.getId(), me.getId(), Instant.now());
        accepted.respond(Friendship.Status.ACCEPTED, Instant.now());
        when(friendships.findAcceptedWith(eq(me.getId()), anyCollection())).thenReturn(List.of(accepted));

        CheckResponse r = service.check(me.getId(), List.of(ece.getId(), stranger));
        assertThat(r.allFriends()).isFalse();
        assertThat(r.notFriends()).containsExactly(stranger);

        assertThat(service.check(me.getId(), List.of(ece.getId())).allFriends()).isTrue();
    }
}
