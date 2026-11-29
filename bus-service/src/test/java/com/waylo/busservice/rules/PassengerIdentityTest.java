package com.waylo.busservice.rules;

import com.waylo.busservice.domain.Gender;
import com.waylo.busservice.dto.BusDtos.PassengerItem;
import com.waylo.busservice.exception.ApiException;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PassengerIdentityTest {

    /** Builds a valid TCKN from nine free digits with the official algorithm. */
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

    private static PassengerItem item(int seat, String type, String number, String nat) {
        return new PassengerItem(seat, "Ali Veli", Gender.MALE, type, number, nat);
    }

    private static void assertCode(Runnable r, String code) {
        assertThatThrownBy(r::run).isInstanceOfSatisfying(ApiException.class, e -> {
            assertThat(e.getCode()).isEqualTo(code);
            assertThat(e.getStatus().value()).isEqualTo(400);
        });
    }

    @Test
    void generatedTcknsAreValid() {
        for (String nine : List.of("123456789", "987654321", "100000000", "555555555", "246813579")) {
            assertThat(PassengerIdentity.validTckn(tckn(nine))).as(nine).isTrue();
        }
    }

    @Test
    void offByOneCheckDigitsAreInvalid() {
        String ok = tckn("123456789");
        for (int pos : new int[]{9, 10}) {
            char c = ok.charAt(pos);
            String bad = ok.substring(0, pos) + (char) ('0' + (c - '0' + 1) % 10) + ok.substring(pos + 1);
            assertThat(PassengerIdentity.validTckn(bad)).as("pos " + pos).isFalse();
        }
    }

    @Test
    void firstDigitZeroWrongLengthAndNonDigitsAreInvalid() {
        assertThat(PassengerIdentity.validTckn(tckn("023456789"))).isFalse();
        assertThat(PassengerIdentity.validTckn(tckn("123456789") + "0")).isFalse();
        assertThat(PassengerIdentity.validTckn(tckn("123456789").substring(0, 10))).isFalse();
        assertThat(PassengerIdentity.validTckn("1234567890a")).isFalse();
        assertThat(PassengerIdentity.validTckn(null)).isFalse();
    }

    @Test
    void passportIsNormalizedAndNeedsNonTurkishNationality() {
        var id = PassengerIdentity.normalize(0, 3, "PASSPORT", " ab 12-3".replace("-", "") + "45", "de");
        assertThat(id.type()).isEqualTo("PASSPORT");
        assertThat(id.number()).isEqualTo("AB12345");
        assertThat(id.nationality()).isEqualTo("DE");
        assertCode(() -> PassengerIdentity.normalize(0, 3, "PASSPORT", "AB12345", "TR"), "INVALID_IDENTITY");
        assertCode(() -> PassengerIdentity.normalize(0, 3, "PASSPORT", "AB12345", "ZZ"), "INVALID_IDENTITY");
        assertCode(() -> PassengerIdentity.normalize(0, 3, "PASSPORT", "AB12345", null), "INVALID_IDENTITY");
        assertCode(() -> PassengerIdentity.normalize(0, 3, "PASSPORT", "AB12", "DE"), "INVALID_IDENTITY");
        assertCode(() -> PassengerIdentity.normalize(0, 3, "PASSPORT", "AB-12345", "DE"), "INVALID_IDENTITY");
        assertCode(() -> PassengerIdentity.normalize(0, 3, "PASSPORT", "A".repeat(21), "DE"), "INVALID_IDENTITY");
    }

    @Test
    void missingOrUnknownTypeIsRejectedWithSeatInMessage() {
        assertCode(() -> PassengerIdentity.validateAll(List.of(item(7, null, "x", null))), "INVALID_IDENTITY");
        assertCode(() -> PassengerIdentity.validateAll(List.of(item(7, "VISA", "12345", null))), "INVALID_IDENTITY");
        assertThatThrownBy(() -> PassengerIdentity.validateAll(List.of(item(7, "TCKN", "123", null))))
                .hasMessageContaining("Passenger 1").hasMessageContaining("seat 7").hasMessageNotContaining("123 ");
    }

    @Test
    void sameIdentityTwiceIsDuplicateButDifferentOnesPass() {
        String a = tckn("123456789");
        assertCode(() -> PassengerIdentity.validateAll(List.of(item(1, "TCKN", a, null), item(2, "TCKN", a, null))),
                "DUPLICATE_IDENTITY");
        assertCode(() -> PassengerIdentity.validateAll(List.of(item(1, "PASSPORT", "ab12345", "DE"),
                item(2, "PASSPORT", "AB 12345", "DE"))), "DUPLICATE_IDENTITY");
        assertThat(PassengerIdentity.validateAll(List.of(item(1, "TCKN", a, null),
                item(2, "TCKN", tckn("987654321"), null), item(3, "PASSPORT", "AB12345", "DE")))).hasSize(3);
    }

    @Test
    void masksKeepOnlyLastFourDigits() {
        assertThat(PassengerIdentity.mask("TCKN", "12345678950")).isEqualTo("*******8950");
        assertThat(PassengerIdentity.mask("PASSPORT", "AB125678")).isEqualTo("****5678");
        assertThat(PassengerIdentity.mask(null, null)).isNull();
    }
}
