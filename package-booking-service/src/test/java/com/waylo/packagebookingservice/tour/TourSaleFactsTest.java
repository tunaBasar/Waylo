package com.waylo.packagebookingservice.tour;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** TOUR-TRUST-CONTRACT 1 and 3: the sale facts of a tour item (y7: 2 x 6.900 + tek kişilik oda 2.200 = 16.000). */
class TourSaleFactsTest {

    private static Tour tour() {
        Tour t = new Tour();
        t.priceAdult = new BigDecimal("6900.00");
        t.singleSupplement = new BigDecimal("2200.00");
        t.hotel = "Göreme'de 4 yıldızlı otel ya da dengi";
        t.meetingPoint = "İzmir Otogar";
        t.roommateRule = "SINGLE_SUPPLEMENT";
        t.planJson = "[{\"day\":1,\"title\":\"Yol\",\"text\":null,\"breakfast\":false,\"lunch\":true,\"dinner\":true},"
                + "{\"day\":2,\"title\":\"Vadiler\",\"text\":null,\"breakfast\":true,\"lunch\":true,\"dinner\":false}]";
        return t;
    }

    private static TourHold hold(String total) {
        TourHold h = new TourHold();
        h.adults = 2;
        h.singleRooms = 1;
        h.totalAmount = new BigDecimal(total);
        return h;
    }

    @Test
    void priceLinesRoomsHotelMealsAndInsurance() {
        TourDtos.Insurance ins = new TourDtos.Insurance("ÖRNEK Sigorta A.Ş.", "P-1", LocalDate.of(2027, 1, 1), LocalDate.of(2027, 12, 31));
        String json = TourSaleFacts.json(tour(), new TourDeparture(), hold("16000.00"),
                List.of(Map.of("name", "Fatma Yılmaz", "singleRoom", true), Map.of("name", "Ali Yılmaz")), ins);
        JsonNode n = TourService.JSON.readTree(json);
        assertThat(n.get("priceLines")).hasSize(2);
        assertThat(n.get("priceLines").get(0).get("quantity").asInt()).isEqualTo(2);
        assertThat(n.get("priceLines").get(0).get("amount").decimalValue()).isEqualByComparingTo("13800");
        assertThat(n.get("priceLines").get(1).get("kind").asString()).isEqualTo("SINGLE_ROOM");
        assertThat(n.get("singleRoomGuests").get(0).asString()).isEqualTo("Fatma Yılmaz");
        assertThat(n.get("hotel").asString()).startsWith("Göreme");
        assertThat(n.get("meals").get("breakfast").asInt()).isEqualTo(1);
        assertThat(n.get("meals").get("lunch").asInt()).isEqualTo(2);
        assertThat(n.get("meals").get("dinner").asInt()).isEqualTo(1);
        assertThat(n.get("insurance").get("policyNumber").asString()).isEqualTo("P-1");
    }

    @Test
    void linesThatDoNotAddUpToTheTotalAreLeftOut_andAnOldTourHasNoMeals() {
        Tour t = tour();
        t.planJson = "[{\"day\":1,\"title\":\"Yol\",\"text\":null}]";
        JsonNode n = TourService.JSON.readTree(TourSaleFacts.json(t, new TourDeparture(), hold("15000.00"), List.of(), null));
        assertThat(n.has("priceLines")).isFalse();
        assertThat(n.has("meals")).isFalse();
        assertThat(n.has("insurance")).isFalse();
        assertThat(TourSaleFacts.json(null)).isNull();
    }
}
