package com.waylo.carrentalservice.client;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** w1 (01.01.2027): deleted (auth answered without it), unreachable (auth did not answer) and found stay apart. */
class OrgLookupTest {

    private record Org(UUID id, String name) { }

    private final UUID found = UUID.randomUUID();
    private final UUID deleted = UUID.randomUUID();

    @Test
    void foundOrganizationHasItsName() {
        OrgLookup<Org> l = OrgLookup.of(List.of(found), ids -> List.of(new Org(found, "Mavi Hat Seyahat")), Org::id);
        assertThat(l.found().get(found).name()).isEqualTo("Mavi Hat Seyahat");
        assertThat(l.isGone(found)).isFalse();
    }

    @Test
    void anIdTheAnswerLeftOutIsDeleted() {
        OrgLookup<Org> l = OrgLookup.of(List.of(found, deleted), ids -> List.of(new Org(found, "A")), Org::id);
        assertThat(l.isGone(deleted)).isTrue();
        assertThat(l.found()).containsOnlyKeys(found);
    }

    @Test
    void unreachableAuthMarksNothingDeleted() {
        OrgLookup<Org> l = OrgLookup.of(List.of(found, deleted), ids -> { throw new IllegalStateException("auth down"); }, Org::id);
        assertThat(l.found()).isEmpty();
        assertThat(l.gone()).isEmpty();
    }
}
