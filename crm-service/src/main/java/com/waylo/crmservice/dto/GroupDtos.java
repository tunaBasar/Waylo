package com.waylo.crmservice.dto;

import com.waylo.crmservice.domain.GroupOffer;
import com.waylo.crmservice.domain.GroupOfferLine;
import com.waylo.crmservice.domain.GroupRequest;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

/** DECISIONS-3112-CONTRACT 7.2 to 7.4 bodies. */
public final class GroupDtos {

    private GroupDtos() {}

    /** needs: HOTEL, BUS, FLIGHT, CAR, TOUR. childrenAges: one age (0..17) per child. */
    public record CreateRequest(String organizationKind, String organizationName, List<String> needs, String origin,
                                String destination, LocalDate startDate, LocalDate endDate, String flexibility, Integer adults,
                                List<Integer> childrenAges, Integer wheelchairUsers, String specialNeeds, Integer rooms,
                                String budget, String note, String contactName, String contactPhone, String contactEmail) {}

    public record OfferLineRequest(String description, Integer quantity, BigDecimal unitPrice, BigDecimal vatRate) {}

    public record OfferRequest(List<OfferLineRequest> lines, LocalDate validUntil, String conditions) {}

    public record NoteRequest(String internalNote) {}

    /** contentBase64: the file bytes (UTF-8 or Windows-1254); or text: pasted rows. dryRun: check only, store nothing. */
    public record PassengerUpload(String contentBase64, String text, Boolean dryRun) {}

    public record OfferLineResponse(int position, String description, int quantity, BigDecimal unitPrice, BigDecimal vatRate,
                                    BigDecimal amount) {
        static OfferLineResponse of(GroupOfferLine l) {
            return new OfferLineResponse(l.getPosition(), l.getDescription(), l.getQuantity(), l.getUnitPrice(), l.getVatRate(), l.amount());
        }
    }

    /** expired: the validity has passed (Europe/Istanbul), it can no longer be accepted. */
    public record OfferResponse(UUID id, String status, List<OfferLineResponse> lines, BigDecimal total, String currency,
                                LocalDate validUntil, String conditions, Instant createdAt, Instant decidedAt, boolean expired) {
        public static OfferResponse of(GroupOffer o, LocalDate today) {
            return new OfferResponse(o.getId(), o.getStatus().name(), o.getLines().stream().map(OfferLineResponse::of).toList(),
                    o.getTotal(), o.getCurrency(), o.getValidUntil(), o.getConditions(), o.getCreatedAt(), o.getDecidedAt(),
                    o.getStatus() == GroupOffer.Status.SENT && o.expiredOn(today));
        }
    }

    /** internalNote is filled for operations only. */
    public record RequestResponse(UUID id, String status, String organizationKind, String organizationName, List<String> needs,
                                  String origin, String destination, LocalDate startDate, LocalDate endDate, String flexibility,
                                  int adults, List<Integer> childrenAges, int wheelchairUsers, String specialNeeds, Integer rooms,
                                  String budget, String note, String contactName, String contactPhone, String contactEmail,
                                  String internalNote, Instant createdAt, Instant updatedAt, OfferResponse offer,
                                  long passengerCount) {
        public static RequestResponse of(GroupRequest r, OfferResponse offer, boolean admin, long passengers) {
            return new RequestResponse(r.getId(), r.getStatus().name(), r.getOrganizationKind().name(), r.getOrganizationName(),
                    split(r.getNeeds()), r.getOrigin(), r.getDestination(), r.getStartDate(), r.getEndDate(), r.getFlexibility().name(),
                    r.getAdults(), ages(r.getChildrenAges()), r.getWheelchairUsers(), r.getSpecialNeeds(), r.getRooms(), r.getBudget(),
                    r.getNote(), r.getContactName(), r.getContactPhone(), r.getContactEmail(), admin ? r.getInternalNote() : null,
                    r.getCreatedAt(), r.getUpdatedAt(), offer, passengers);
        }
    }

    public record WaitingResponse(long count, Instant oldestAt) {}

    /** Masked passenger for screens: identity tail only, birth year only. */
    public record PassengerView(int position, String firstName, String lastInitial, Integer birthYear, String gender,
                                String identityType, String maskedIdentity, String nationality) {}

    public record CheckedRow(int line, boolean ok, List<String> errors, PassengerView passenger) {}

    public record PassengerCheck(List<CheckedRow> rows, List<String> fileErrors, boolean saved, int count) {}

    /** Yolcularım import: added, skipped as already saved, not added because of the 20 limit, and wrong rows. */
    public record TravellerImport(int added, int duplicates, int overLimit, List<CheckedRow> rows, List<String> fileErrors) {}

    static List<String> split(String csv) {
        return csv == null || csv.isBlank() ? List.of() : Arrays.stream(csv.split(",")).map(String::trim).toList();
    }

    static List<Integer> ages(String csv) {
        return csv == null || csv.isBlank() ? List.of() : Arrays.stream(csv.split(",")).map(s -> Integer.parseInt(s.trim())).toList();
    }
}
