package com.waylo.hotelservice.documents;

import com.waylo.hotelservice.documents.HotelDocumentDtos.RequirementView;
import com.waylo.hotelservice.exception.PublicationException;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class HotelDocumentRequirementsTest {

    static final LocalDate TODAY = LocalDate.of(2026, 12, 3);
    final UUID org = UUID.randomUUID();
    final UUID hotel = UUID.randomUUID();
    final UUID otherHotel = UUID.randomUUID();

    private HotelDocument doc(HotelDocumentType type, UUID hotelId, HotelDocumentStatus status, LocalDate validUntil, String reason) {
        HotelDocument d = new HotelDocument();
        d.id = UUID.randomUUID();
        d.organizationId = org;
        d.hotelId = hotelId;
        d.type = type;
        d.status = status;
        d.validUntil = validUntil;
        d.rejectReason = reason;
        d.documentNumber = "N-" + status;
        return d;
    }

    private HotelDocument tourism(HotelDocumentStatus status, LocalDate validUntil) {
        return doc(HotelDocumentType.TOURISM_CERTIFICATE, hotel, status, validUntil, status == HotelDocumentStatus.REJECTED ? "Okunmuyor" : null);
    }

    // ---- the five states

    @Test
    void approvedWhenAnApprovedRowIsValidOrHasNoEndDate() {
        HotelDocument noEnd = tourism(HotelDocumentStatus.APPROVED, null);
        assertThat(HotelDocumentRequirements.evaluate(List.of(noEnd), TODAY).state()).isEqualTo(RequirementState.APPROVED);
        HotelDocument today = tourism(HotelDocumentStatus.APPROVED, TODAY);
        RequirementView v = HotelDocumentRequirements.evaluate(List.of(today), TODAY);
        assertThat(v.state()).isEqualTo(RequirementState.APPROVED);
        assertThat(v.documentId()).isEqualTo(today.id);
    }

    @Test
    void approvedBeatsANewerPendingUpload() {
        HotelDocument newerPending = tourism(HotelDocumentStatus.PENDING, null);
        HotelDocument approved = tourism(HotelDocumentStatus.APPROVED, null);
        assertThat(HotelDocumentRequirements.evaluate(List.of(newerPending, approved), TODAY).state())
                .isEqualTo(RequirementState.APPROVED);
    }

    @Test
    void pendingWhenTheNewestRowIsPendingAndNothingValidIsApproved() {
        HotelDocument pending = tourism(HotelDocumentStatus.PENDING, null);
        HotelDocument oldRejected = tourism(HotelDocumentStatus.REJECTED, null);
        RequirementView v = HotelDocumentRequirements.evaluate(List.of(pending, oldRejected), TODAY);
        assertThat(v.state()).isEqualTo(RequirementState.PENDING);
        assertThat(v.documentId()).isEqualTo(pending.id);
    }

    @Test
    void expiredWhenAllApprovedRowsHaveEnded_evenIfTheNewestIsRejected() {
        HotelDocument expired = tourism(HotelDocumentStatus.APPROVED, TODAY.minusDays(1));
        assertThat(HotelDocumentRequirements.evaluate(List.of(expired), TODAY).state()).isEqualTo(RequirementState.EXPIRED);
        HotelDocument rejectedNewer = tourism(HotelDocumentStatus.REJECTED, null);
        assertThat(HotelDocumentRequirements.evaluate(List.of(rejectedNewer, expired), TODAY).state())
                .isEqualTo(RequirementState.EXPIRED);
    }

    @Test
    void pendingStillBeatsExpired() {
        HotelDocument pending = tourism(HotelDocumentStatus.PENDING, null);
        HotelDocument expired = tourism(HotelDocumentStatus.APPROVED, TODAY.minusDays(30));
        assertThat(HotelDocumentRequirements.evaluate(List.of(pending, expired), TODAY).state())
                .isEqualTo(RequirementState.PENDING);
    }

    @Test
    void rejectedCarriesTheReasonOfTheNewestRow() {
        HotelDocument rejected = tourism(HotelDocumentStatus.REJECTED, null);
        RequirementView v = HotelDocumentRequirements.evaluate(List.of(rejected), TODAY);
        assertThat(v.state()).isEqualTo(RequirementState.REJECTED);
        assertThat(v.rejectReason()).isEqualTo("Okunmuyor");
        assertThat(v.documentId()).isEqualTo(rejected.id);
    }

    @Test
    void missingWhenThereAreNoRows() {
        RequirementView v = HotelDocumentRequirements.evaluate(List.of(), TODAY);
        assertThat(v.state()).isEqualTo(RequirementState.MISSING);
        assertThat(v.documentId()).isNull();
    }

    // ---- Istanbul date

    @Test
    void todayIsTheIstanbulDateNotTheUtcDate() {
        // 2026-12-03T22:30Z is already 2026-12-04 01:30 in Istanbul (UTC+3).
        Clock late = Clock.fixed(Instant.parse("2026-12-03T22:30:00Z"), ZoneOffset.UTC);
        HotelDocumentRequirements req = new HotelDocumentRequirements(mock(HotelDocumentRepository.class), late);
        assertThat(req.today()).isEqualTo(LocalDate.of(2026, 12, 4));

        HotelDocument endsUtcToday = tourism(HotelDocumentStatus.APPROVED, LocalDate.of(2026, 12, 3));
        assertThat(HotelDocumentRequirements.evaluate(List.of(endsUtcToday), req.today()).state())
                .isEqualTo(RequirementState.EXPIRED);
        assertThat(HotelDocumentRequirements.evaluate(List.of(endsUtcToday), LocalDate.of(2026, 12, 3)).state())
                .isEqualTo(RequirementState.APPROVED);
    }

    // ---- row selection and the gate

    @Test
    void rowSelectionKeepsTaxOrgLevelAndTourismPerHotel() {
        HotelDocument tax = doc(HotelDocumentType.TAX_CERTIFICATE, null, HotelDocumentStatus.APPROVED, null, null);
        HotelDocument mine = tourism(HotelDocumentStatus.APPROVED, null);
        HotelDocument other = doc(HotelDocumentType.TOURISM_CERTIFICATE, otherHotel, HotelDocumentStatus.APPROVED, null, null);
        List<HotelDocument> all = List.of(tax, mine, other);
        assertThat(HotelDocumentRequirements.taxRows(all)).containsExactly(tax);
        assertThat(HotelDocumentRequirements.tourismRows(all, hotel)).containsExactly(mine);
    }

    private HotelDocumentRequirements gate(List<HotelDocument> rows) {
        HotelDocumentRepository repo = mock(HotelDocumentRepository.class);
        when(repo.findByOrganizationIdOrderByCreatedAtDesc(org)).thenReturn(rows);
        return new HotelDocumentRequirements(repo, Clock.fixed(Instant.parse("2026-12-03T09:00:00Z"), ZoneOffset.UTC));
    }

    @Test
    void gatePassesWhenBothRequirementsAreApproved() {
        HotelDocument tax = doc(HotelDocumentType.TAX_CERTIFICATE, null, HotelDocumentStatus.APPROVED, null, null);
        gate(List.of(tax, tourism(HotelDocumentStatus.APPROVED, null))).requireApproved(org, hotel);
    }

    @Test
    void gateThrows409DocumentsMissingNamingEveryMissingType() {
        assertThatThrownBy(() -> gate(List.of()).requireApproved(org, hotel))
                .isInstanceOfSatisfying(PublicationException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(409);
                    assertThat(e.getCode()).isEqualTo("DOCUMENTS_MISSING");
                    assertThat(e.getMessage()).contains("TAX_CERTIFICATE").contains("TOURISM_CERTIFICATE");
                    assertThat(e.getDetails()).isEqualTo(Map.of("missing", List.of("TAX_CERTIFICATE", "TOURISM_CERTIFICATE")));
                });
    }

    @Test
    void gateNamesOnlyTheTypeThatIsNotApproved() {
        HotelDocument tax = doc(HotelDocumentType.TAX_CERTIFICATE, null, HotelDocumentStatus.APPROVED, null, null);
        assertThatThrownBy(() -> gate(List.of(tax, tourism(HotelDocumentStatus.PENDING, null))).requireApproved(org, hotel))
                .isInstanceOfSatisfying(PublicationException.class, e -> {
                    assertThat(e.getMessage()).contains("TOURISM_CERTIFICATE").doesNotContain("TAX_CERTIFICATE");
                    assertThat(e.getDetails()).isEqualTo(Map.of("missing", List.of("TOURISM_CERTIFICATE")));
                });
    }

    @Test
    void gateIgnoresAnotherHotelsCertificateAndTreatsExpiredAsMissing() {
        HotelDocument tax = doc(HotelDocumentType.TAX_CERTIFICATE, null, HotelDocumentStatus.APPROVED, LocalDate.of(2026, 12, 2), null);
        HotelDocument other = doc(HotelDocumentType.TOURISM_CERTIFICATE, otherHotel, HotelDocumentStatus.APPROVED, null, null);
        assertThatThrownBy(() -> gate(List.of(tax, other)).requireApproved(org, hotel))
                .isInstanceOfSatisfying(PublicationException.class, e ->
                        assertThat(e.getDetails()).isEqualTo(Map.of("missing", List.of("TAX_CERTIFICATE", "TOURISM_CERTIFICATE"))));
    }
}
