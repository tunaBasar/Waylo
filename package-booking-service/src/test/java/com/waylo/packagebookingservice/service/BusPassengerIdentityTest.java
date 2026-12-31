package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.dto.BusOrderCreateRequest.Passenger;
import com.waylo.packagebookingservice.exception.InvalidIdentityException;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class BusPassengerIdentityTest {

    /** Valid TCKN from nine digits with the official algorithm. */
    static String tckn(String nine) {
        int[] d = new int[11];
        for (int i = 0; i < 9; i++) d[i] = nine.charAt(i) - '0';
        d[9] = Math.floorMod((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7]), 10);
        int sum = 0;
        for (int i = 0; i < 10; i++) sum += d[i];
        d[10] = sum % 10;
        StringBuilder sb = new StringBuilder();
        for (int x : d) sb.append(x);
        return sb.toString();
    }

    private static Passenger p(int seat, String type, String number, String nat) {
        return new Passenger(seat, " Ali Veli ", "MALE", type, number, nat);
    }

    private static void assertCode(List<Passenger> ps, String code) {
        assertThatThrownBy(() -> BusPassengerIdentity.toHoldPassengers(ps))
                .isInstanceOfSatisfying(InvalidIdentityException.class, e -> assertThat(e.getCode()).isEqualTo(code));
    }

    @Test
    void birthDateAndGuardianArePassedToTheBusHold() {
        var out = BusPassengerIdentity.toHoldPassengers(List.of(
                new Passenger(1, "Ali Veli", "MALE", "TCKN", tckn("123456789"), null, null, java.time.LocalDate.of(1990, 1, 2), null, null, null),
                new Passenger(2, "Can Veli", "MALE", "TCKN", tckn("223456789"), null, null, java.time.LocalDate.of(2015, 3, 4), null, "05321112233", 1)));
        assertThat(out.get(0).birthDate()).isEqualTo(java.time.LocalDate.of(1990, 1, 2));
        assertThat(out.get(1).guardianSeatNo()).isEqualTo(1);
        assertThat(out.get(1).guardianPhone()).isEqualTo("05321112233");
    }

    @Test
    void validTcknAndPassportAreNormalizedAndMapped() {
        var out = BusPassengerIdentity.toHoldPassengers(List.of(p(1, "TCKN", tckn("123456789"), null),
                p(2, "PASSPORT", "ab 12345", "de")));
        assertThat(out.get(0).identityType()).isEqualTo("TCKN");
        assertThat(out.get(0).name()).isEqualTo("Ali Veli");
        assertThat(out.get(1).identityNumber()).isEqualTo("AB12345");
        assertThat(out.get(1).nationality()).isEqualTo("DE");
    }

    @Test
    void offByOneFirstZeroAndWrongLengthTcknAreRejected() {
        String ok = tckn("123456789");
        String off = ok.substring(0, 10) + (char) ('0' + (ok.charAt(10) - '0' + 1) % 10);
        assertCode(List.of(p(1, "TCKN", off, null)), "INVALID_IDENTITY");
        assertCode(List.of(p(1, "TCKN", tckn("023456789"), null)), "INVALID_IDENTITY");
        assertCode(List.of(p(1, "TCKN", ok.substring(1), null)), "INVALID_IDENTITY");
    }

    @Test
    void passportRulesAreEnforced() {
        assertCode(List.of(p(1, "PASSPORT", "AB12345", "TR")), "INVALID_IDENTITY");
        assertCode(List.of(p(1, "PASSPORT", "AB12345", null)), "INVALID_IDENTITY");
        assertCode(List.of(p(1, "PASSPORT", "AB1", "DE")), "INVALID_IDENTITY");
        assertCode(List.of(p(1, "PASSPORT", "AB-12345", "DE")), "INVALID_IDENTITY");
        assertCode(List.of(p(1, "VISA", "AB12345", "DE")), "INVALID_IDENTITY");
    }

    @Test
    void duplicateIdentityInOneBookingIsRejected() {
        String a = tckn("123456789");
        assertCode(List.of(p(1, "TCKN", a, null), p(2, "TCKN", a, null)), "DUPLICATE_IDENTITY");
    }
}
