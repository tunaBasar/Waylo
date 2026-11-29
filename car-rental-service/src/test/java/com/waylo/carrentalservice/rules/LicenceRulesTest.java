package com.waylo.carrentalservice.rules;

import com.waylo.carrentalservice.exception.ApiException;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class LicenceRulesTest {

    private static final LocalDate TODAY = LocalDate.of(2027, 2, 1);
    private static final LocalDate BIRTH = LocalDate.of(1995, 3, 3);
    private static final LocalDate ISSUE = LocalDate.of(2015, 6, 1);
    private static final LocalDate EXPIRY = LocalDate.of(2035, 6, 1);

    private static void invalid(String name, String cls, LocalDate birth, LocalDate issue, LocalDate expiry, String field) {
        assertThatThrownBy(() -> LicenceRules.validateUpload(name, cls, birth, issue, expiry, TODAY))
                .isInstanceOfSatisfying(ApiException.class, e -> {
                    org.assertj.core.api.Assertions.assertThat(e.getCode()).isEqualTo("INVALID_LICENCE");
                    org.assertj.core.api.Assertions.assertThat(e.getMessage()).contains(field);
                });
    }

    @Test
    void valid_isAccepted() {
        assertThatCode(() -> LicenceRules.validateUpload("Ayse", "B", BIRTH, ISSUE, EXPIRY, TODAY)).doesNotThrowAnyException();
        assertThatCode(() -> LicenceRules.validateUpload("Ayse", "BE", BIRTH, ISSUE, EXPIRY, TODAY)).doesNotThrowAnyException();
    }

    @Test
    void nameAndClass_areRequired() {
        invalid(" ", "B", BIRTH, ISSUE, EXPIRY, "fullName");
        invalid("Ayse", "A2", BIRTH, ISSUE, EXPIRY, "licenceClass");
        invalid("Ayse", null, BIRTH, ISSUE, EXPIRY, "licenceClass");
        invalid("Ayse", "B", null, ISSUE, EXPIRY, "birthDate");
    }

    @Test
    void under18AtUpload_isInvalid_exactly18IsValid() {
        invalid("Ayse", "B", LocalDate.of(2009, 2, 2), LocalDate.of(2027, 2, 1), EXPIRY, "birthDate");
        assertThatCode(() -> LicenceRules.validateUpload("Ayse", "B", LocalDate.of(2009, 2, 1),
                LocalDate.of(2027, 2, 1), EXPIRY, TODAY)).doesNotThrowAnyException();
    }

    @Test
    void issueBefore18thBirthday_isInvalid() {
        invalid("Ayse", "B", BIRTH, LocalDate.of(2013, 3, 2), EXPIRY, "issueDate");
    }

    @Test
    void issueInFuture_isInvalid() {
        invalid("Ayse", "B", BIRTH, TODAY.plusDays(1), EXPIRY, "issueDate");
    }

    @Test
    void expiryTodayOrBeforeIssue_isInvalid() {
        invalid("Ayse", "B", BIRTH, ISSUE, TODAY, "expiryDate");
        invalid("Ayse", "B", BIRTH, ISSUE, ISSUE, "expiryDate");
    }
}
