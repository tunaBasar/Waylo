package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.GroupOfferDetails;
import com.waylo.crmservice.dto.GroupDtos.OfferDetails;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** D152: a hotel chosen from the catalogue keeps its id, a typed one has none, no name means no id. */
class GroupOfferHotelIdTest {

    private static OfferDetails d(String name, UUID id) {
        return new OfferDetails(name, 4, null, null, null, null, null, null, null, null, null, null, id);
    }

    @Test
    void chosenHotelKeepsItsId() {
        UUID id = UUID.randomUUID();
        GroupOfferDetails x = GroupOfferRules.details(d("Kordon Otel", id));
        assertThat(x.getHotelId()).isEqualTo(id);
        assertThat(OfferDetails.of(x).hotelId()).isEqualTo(id);
    }

    @Test
    void typedHotelAndEmptyNameHaveNoId() {
        assertThat(GroupOfferRules.details(d("Kordon Otel", null)).getHotelId()).isNull();
        assertThat(GroupOfferRules.details(d("  ", UUID.randomUUID())).getHotelId()).isNull();
    }
}
