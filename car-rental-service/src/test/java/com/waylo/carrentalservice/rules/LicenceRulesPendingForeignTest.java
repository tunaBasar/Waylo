package com.waylo.carrentalservice.rules;

import com.waylo.carrentalservice.domain.DriverLicence;
import com.waylo.carrentalservice.domain.LicenceStatus;
import com.waylo.carrentalservice.domain.Rental;
import com.waylo.carrentalservice.exception.ApiException;
import com.waylo.carrentalservice.exception.BusinessRuleException;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** DECISIONS-3112 2.1, 2.3 and 2.5: pending hold gate, pickup seam, foreign licences. */
class LicenceRulesPendingForeignTest {

    private static final LocalDate TODAY = LocalDate.of(2027, 2, 1);
    private static final Instant NOW = Instant.parse("2027-02-01T09:00:00Z");

    @Test
    void foreignLicence_mayBeOther_andIssuedBefore18() {
        // issued at 17 abroad: allowed for a foreign licence, refused for a Turkish one
        LocalDate birth = LocalDate.of(2000, 6, 1);
        LocalDate issue = LocalDate.of(2017, 7, 1);
        assertThatCode(() -> LicenceRules.validateUpload("DE", "Anna Muller", "OTHER", birth, issue,
                LocalDate.of(2030, 1, 1), TODAY)).doesNotThrowAnyException();
        assertThatThrownBy(() -> LicenceRules.validateUpload("TR", "Ayse", "B", birth, issue,
                LocalDate.of(2030, 1, 1), TODAY)).isInstanceOf(ApiException.class).hasMessageContaining("18th birthday");
        assertThatThrownBy(() -> LicenceRules.validateUpload("TR", "Ayse", "OTHER", birth, LocalDate.of(2019, 1, 1),
                LocalDate.of(2030, 1, 1), TODAY)).isInstanceOf(ApiException.class).hasMessageContaining("B or BE");
    }

    @Test
    void foreignLicence_stillNeeds18AtUpload() {
        assertThatThrownBy(() -> LicenceRules.validateUpload("DE", "Anna", "B", LocalDate.of(2009, 6, 1),
                LocalDate.of(2026, 1, 1), LocalDate.of(2030, 1, 1), TODAY))
                .isInstanceOf(ApiException.class).hasMessageContaining("18");
    }

    @Test
    void country_isNormalisedAndChecked() {
        assertThat(LicenceRules.country(null)).isEqualTo("TR");
        assertThat(LicenceRules.country(" de ")).isEqualTo("DE");
        assertThatThrownBy(() -> LicenceRules.country("DEU")).isInstanceOf(ApiException.class);
    }

    private static DriverLicence pending() {
        DriverLicence l = new DriverLicence();
        l.status = LicenceStatus.PENDING;
        l.licenceClass = "B";
        l.birthDate = LocalDate.of(1990, 1, 1);
        l.issueDate = LocalDate.of(2010, 1, 1);
        l.expiryDate = LocalDate.of(2035, 1, 1);
        return l;
    }

    @Test
    void pendingGate_exactly24hBefore_isRefused_oneSecondMore_passes() {
        Instant pickup = NOW.plusSeconds(24 * 3600);
        assertThatThrownBy(() -> LicenceRules.checkForHold(pending(), 0, 18, TODAY.plusDays(1), TODAY.plusDays(2), pickup, NOW))
                .isInstanceOf(BusinessRuleException.class)
                .extracting(e -> ((BusinessRuleException) e).getRuleCode()).isEqualTo("DRIVER_LICENCE_PENDING");
        assertThat(LicenceRules.checkForHold(pending(), 0, 18, TODAY.plusDays(1), TODAY.plusDays(2), pickup.plusSeconds(1), NOW))
                .isTrue();
    }

    @Test
    void pendingGate_turkishClassOther_isClass() {
        DriverLicence l = pending();
        l.licenceClass = "OTHER";
        assertThatThrownBy(() -> LicenceRules.checkForHold(l, 0, 18, TODAY.plusDays(5), TODAY.plusDays(6), NOW.plusSeconds(5 * 86400), NOW))
                .extracting(e -> ((BusinessRuleException) e).getRuleCode()).isEqualTo("DRIVER_LICENCE_CLASS");
    }

    @Test
    void approvedGate_isUnchangedAndReturnsFalse() {
        DriverLicence l = pending();
        l.status = LicenceStatus.APPROVED;
        assertThat(LicenceRules.checkForHold(l, 0, 18, TODAY, TODAY.plusDays(1), NOW.plusSeconds(3 * 3600), NOW)).isFalse();
    }

    @Test
    void approvedForeignLicenceWithOther_isClass() {
        DriverLicence l = pending();
        l.status = LicenceStatus.APPROVED;
        l.country = "DE";
        l.licenceClass = "OTHER";
        assertThatThrownBy(() -> LicenceRules.checkForRental(l, 0, 18, TODAY, TODAY.plusDays(1)))
                .extracting(e -> ((BusinessRuleException) e).getRuleCode()).isEqualTo("DRIVER_LICENCE_CLASS");
    }

    @Test
    void pickup_refusesWaitingOrLicenceCancelledRental() {
        Rental r = new Rental();
        assertThatCode(() -> LicenceRules.checkForPickup(r)).doesNotThrowAnyException();
        r.licencePending = true;
        assertThatThrownBy(() -> LicenceRules.checkForPickup(r))
                .extracting(e -> ((BusinessRuleException) e).getRuleCode()).isEqualTo("DRIVER_LICENCE_NOT_APPROVED");
        r.licencePending = false;
        r.cancelReason = "LICENCE_DEADLINE";
        assertThatThrownBy(() -> LicenceRules.checkForPickup(r)).isInstanceOf(BusinessRuleException.class);
    }
}
