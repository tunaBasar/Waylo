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
}
