package com.waylo.packagebookingservice.client;

import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** hog 01.01.2027: a yes from the 30 s cache, a no asked fresh once (at most once a second); auth down = no. */
class ActiveOrganizationsTest {

    AuthOrganizationClient auth = mock(AuthOrganizationClient.class);
    AtomicReference<Instant> now = new AtomicReference<>(Instant.parse("2027-01-01T10:00:00Z"));
    Clock clock = new Clock() {
        public java.time.ZoneId getZone() { return ZoneOffset.UTC; }
        public Clock withZone(java.time.ZoneId z) { return this; }
        public Instant instant() { return now.get(); }
    };
    ActiveOrganizations orgs = new ActiveOrganizations(auth, clock);
    UUID old = UUID.randomUUID(), fresh = UUID.randomUUID();

    @Test
    void approvedAfterTheCacheWasFilled_sellsAtOnce() {
        when(auth.activeIds()).thenReturn(List.of(old), List.of(old, fresh));
        assertThat(orgs.isActive(old)).isTrue();
        assertThat(orgs.isActive(fresh)).isTrue();
    }

    @Test
    void suspendedAfterTheCacheWasFilled_yesAtMost30s() {
        when(auth.activeIds()).thenReturn(List.of(old), List.of());
        assertThat(orgs.isActive(old)).isTrue();
        now.set(now.get().plusSeconds(25));
        assertThat(orgs.isActive(old)).isTrue();
        now.set(now.get().plusSeconds(6));
        assertThat(orgs.isActive(old)).isFalse();
    }

    @Test
    void authDown_no() {
        when(auth.activeIds()).thenThrow(new RuntimeException("down"));
        assertThat(orgs.isActive(old)).isFalse();
    }
}
