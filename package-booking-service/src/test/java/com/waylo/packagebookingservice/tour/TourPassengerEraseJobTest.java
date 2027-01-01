package com.waylo.packagebookingservice.tour;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** KVKK: the erased list keeps name, age, child and room; identity, birth date, guardian and phones are gone. */
class TourPassengerEraseJobTest {

    @Test
    void erasedKeepsOnlyNameAgeChildAndRoom() {
        String json = "[{\"name\":\"Ayşe Demir\",\"identityType\":\"TCKN\",\"identityNumber\":\"10000000146\",\"identityMasked\":\"*******0146\","
                + "\"birthDate\":\"1986-02-01\",\"age\":40,\"child\":false,\"singleRoom\":true,\"phone\":\"+905321112233\"},"
                + "{\"name\":\"Zeynep Demir\",\"identityType\":\"TCKN\",\"identityNumber\":\"10000000212\",\"identityMasked\":\"*******0212\","
                + "\"birthDate\":\"2017-05-02\",\"age\":9,\"child\":true,\"guardianName\":\"Ayşe Demir\",\"guardianPhone\":\"+905321112233\"}]";
        String out = TourPassengerEraseJob.erased(json);
        assertThat(out).doesNotContain("10000000146", "0146", "1986", "+90532", "guardian", "identityType", "birthDate");
        List<Map<String, Object>> list = TourHoldService.passengers(out);
        assertThat(list).hasSize(2);
        assertThat(list.get(0)).containsEntry("name", "Ayşe Demir").containsEntry("age", 40).containsEntry("singleRoom", true)
                .containsEntry("erased", true);
        assertThat(list.get(1)).containsEntry("child", true).containsEntry("age", 9);
        assertThat(out).contains("\"erased\":true"); // the marker the query skips on the next run
    }

    @Test
    void openCaseWaits_closedCaseKeeps90Days_noCase30() {
        java.time.LocalDate today = java.time.LocalDate.of(2027, 6, 1);
        java.util.UUID h1 = java.util.UUID.randomUUID(), h2 = java.util.UUID.randomUUID(), h3 = java.util.UUID.randomUUID(), h4 = java.util.UUID.randomUUID();
        java.util.UUID o1 = java.util.UUID.randomUUID(), o2 = java.util.UUID.randomUUID(), o3 = java.util.UUID.randomUUID(), o4 = java.util.UUID.randomUUID();
        List<Object[]> rows = List.of(
                new Object[] { h1, o1, today.minusDays(40) },                         // no case: erased
                new Object[] { h2, o2, today.minusDays(40) },                         // open case: waits
                new Object[] { h3, o3, java.sql.Date.valueOf(today.minusDays(40)) },  // closed case, 40 days: kept
                new Object[] { h4, o4, today.minusDays(95) });                        // closed case, 95 days: erased
        Map<java.util.UUID, Boolean> cases = Map.of(o2, true, o3, false, o4, false);
        assertThat(TourPassengerEraseJob.erasable(rows, cases, today)).containsExactly(h1, h4);
    }
}
