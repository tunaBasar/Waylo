package com.waylo.crmservice.dto;

import com.waylo.crmservice.domain.GroupOffer;
import com.waylo.crmservice.domain.GroupOfferDetails;
import com.waylo.crmservice.domain.GroupRequestExtra;
import com.waylo.crmservice.service.GroupOfferSums;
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
                                String budget, String note, String contactName, String contactPhone, String contactEmail,
                                Institution institution, AgeGroups ageGroups) {
        public CreateRequest(String organizationKind, String organizationName, List<String> needs, String origin,
                             String destination, LocalDate startDate, LocalDate endDate, String flexibility, Integer adults,
                             List<Integer> childrenAges, Integer wheelchairUsers, String specialNeeds, Integer rooms,
                             String budget, String note, String contactName, String contactPhone, String contactEmail) {
            this(organizationKind, organizationName, needs, origin, destination, startDate, endDate, flexibility, adults, childrenAges,
                    wheelchairUsers, specialNeeds, rooms, budget, note, contactName, contactPhone, contactEmail, null, null);
        }
    }

    /** COMPANY-CUSTOMERS-CONTRACT 1.6: optional invoice identity of the institution, it stands on the offer. */
    public record Institution(String title, String taxOffice, String taxNumber, String phone) {}

    /** COMPANY-CUSTOMERS-CONTRACT 1.6: counts instead of one age per child; leaders are counted within adults and seniors. */
    public record AgeGroups(Integer infants, Integer kids3to6, Integer kids7to12, Integer kids13to17, Integer seniors,
                            Integer girls, Integer boys, Integer leaders) {}

    public record OfferLineRequest(String description, Integer quantity, BigDecimal unitPrice, BigDecimal vatRate,
                                   BigDecimal accommodationTaxRate) {
        public OfferLineRequest(String description, Integer quantity, BigDecimal unitPrice, BigDecimal vatRate) {
            this(description, quantity, unitPrice, vatRate, null);
        }
    }

    /** COMPANY-CUSTOMERS-CONTRACT 1.2: the purchasing-file content, all optional. paymentMethods: HAVALE, KART, VADE, KAPORA. */
    public record OfferDetails(String hotelName, Integer hotelStars, String transportCompany, String programme, String included,
                               String excluded, String cancellationTerms, String changeTerms, List<String> paymentMethods,
                               String paymentTerms, String contactPerson, String signing, UUID hotelId) {
        public OfferDetails(String hotelName, Integer hotelStars, String transportCompany, String programme, String included,
                            String excluded, String cancellationTerms, String changeTerms, List<String> paymentMethods,
                            String paymentTerms, String contactPerson, String signing) {
            this(hotelName, hotelStars, transportCompany, programme, included, excluded, cancellationTerms, changeTerms,
                    paymentMethods, paymentTerms, contactPerson, signing, null);
        }

        public static OfferDetails of(GroupOfferDetails d) {
            return new OfferDetails(d.getHotelName(), d.getHotelStars(), d.getTransportCompany(), d.getProgramme(), d.getIncluded(),
                    d.getExcluded(), d.getCancellationTerms(), d.getChangeTerms(), split(d.getPaymentMethods()), d.getPaymentTerms(),
                    d.getContactPerson(), d.getSigning(), d.getHotelId());
        }
    }

    public record OfferRequest(List<OfferLineRequest> lines, LocalDate validUntil, String conditions, OfferDetails details) {
        public OfferRequest(List<OfferLineRequest> lines, LocalDate validUntil, String conditions) {
            this(lines, validUntil, conditions, null);
        }
    }

    /** kind: QUESTION or CHANGE (customer) or ANSWER; OPS_QUESTION (operations). offerId: the version the message is about. */
    public record MessageRequest(String kind, String body, UUID offerId) {}

    public record MessageResponse(UUID id, String authorRole, String kind, String body, UUID offerId, Integer offerVersion,
                                  Instant createdAt) {}

    public record NoteRequest(String internalNote) {}

    /** contentBase64: the file bytes (UTF-8 or Windows-1254); or text: pasted rows. dryRun: check only, store nothing. */
    public record PassengerUpload(String contentBase64, String text, Boolean dryRun) {}

    public record OfferLineResponse(int position, String description, int quantity, BigDecimal unitPrice, BigDecimal vatRate,
                                    BigDecimal amount, BigDecimal accommodationTaxRate, BigDecimal base, BigDecimal vat,
                                    BigDecimal accommodationTax) {
        /** w1-operasyon-4: base, VAT and accommodation tax of the line (GroupOfferSums.line), the lines add up to the sums. */
        static OfferLineResponse of(GroupOfferLine l) {
            com.waylo.crmservice.service.GroupOfferSums.LineSum s = com.waylo.crmservice.service.GroupOfferSums.line(l);
            return new OfferLineResponse(l.getPosition(), l.getDescription(), l.getQuantity(), l.getUnitPrice(), l.getVatRate(), l.amount(),
                    l.getAccommodationTaxRate(), s.base(), s.vat(), s.accommodationTax());
        }
    }

    /** expired: the validity has passed (Europe/Istanbul), it can no longer be accepted. */
    public record OfferResponse(UUID id, String status, List<OfferLineResponse> lines, BigDecimal total, String currency,
                                LocalDate validUntil, String conditions, Instant createdAt, Instant decidedAt, boolean expired,
                                int versionNo, OfferDetails details, GroupOfferSums.Sums sums) {
        public static OfferResponse of(GroupOffer o, LocalDate today) {
            return of(o, today, 0);
        }

        public static OfferResponse of(GroupOffer o, LocalDate today, int people) {
            return new OfferResponse(o.getId(), o.getStatus().name(), o.getLines().stream().map(OfferLineResponse::of).toList(),
                    o.getTotal(), o.getCurrency(), o.getValidUntil(), o.getConditions(), o.getCreatedAt(), o.getDecidedAt(),
                    o.getStatus() == GroupOffer.Status.SENT && o.expiredOn(today), o.getVersionNo(), OfferDetails.of(o.getDetails()),
                    GroupOfferSums.of(o.getLines(), people));
        }
    }

    /** internalNote is filled for operations only. */
    public record RequestResponse(UUID id, String status, String organizationKind, String organizationName, List<String> needs,
                                  String origin, String destination, LocalDate startDate, LocalDate endDate, String flexibility,
                                  int adults, List<Integer> childrenAges, int wheelchairUsers, String specialNeeds, Integer rooms,
                                  String budget, String note, String contactName, String contactPhone, String contactEmail,
                                  String internalNote, Instant createdAt, Instant updatedAt, OfferResponse offer,
                                  long passengerCount, Institution institution, AgeGroups ageGroups, int people,
                                  List<OfferResponse> previousOffers, List<MessageResponse> messages, boolean waitingForUs,
                                  List<Step> steps) {
        public static RequestResponse of(GroupRequest r, OfferResponse offer, boolean admin, long passengers) {
            return of(r, offer, admin, passengers, List.of(), List.of(), false);
        }

        /** previousOffers: older versions, newest first. waitingForUs: the last message is the customer's. */
        public static RequestResponse of(GroupRequest r, OfferResponse offer, boolean admin, long passengers,
                                         List<OfferResponse> previous, List<MessageResponse> messages, boolean waitingForUs) {
            GroupRequestExtra x = r.getExtra();
            Institution inst = x.getBillingTitle() == null && x.getBillingTaxOffice() == null && x.getBillingTaxNumber() == null
                    && x.getBillingPhone() == null ? null
                    : new Institution(x.getBillingTitle(), x.getBillingTaxOffice(), x.getBillingTaxNumber(), x.getBillingPhone());
            AgeGroups groups = x.getInfants() == null && x.getKids3to6() == null && x.getKids7to12() == null && x.getKids13to17() == null
                    && x.getSeniors() == null && x.getGirls() == null && x.getBoys() == null && x.getLeaders() == null ? null
                    : new AgeGroups(x.getInfants(), x.getKids3to6(), x.getKids7to12(), x.getKids13to17(), x.getSeniors(), x.getGirls(),
                    x.getBoys(), x.getLeaders());
            return new RequestResponse(r.getId(), r.getStatus().name(), r.getOrganizationKind().name(), r.getOrganizationName(),
                    split(r.getNeeds()), r.getOrigin(), r.getDestination(), r.getStartDate(), r.getEndDate(), r.getFlexibility().name(),
                    r.getAdults(), ages(r.getChildrenAges()), r.getWheelchairUsers(), r.getSpecialNeeds(), r.getRooms(), r.getBudget(),
                    r.getNote(), r.getContactName(), r.getContactPhone(), r.getContactEmail(), admin ? r.getInternalNote() : null,
                    r.getCreatedAt(), r.getUpdatedAt(), offer, passengers, inst, groups, GroupDtos.people(r), previous, messages, waitingForUs,
                    GroupDtos.steps(r, offer, passengers));
        }
    }

    /**
     * D152 (3): what comes after acceptance. key: ACCEPTED, CONTRACT_SENT, DEPOSIT_RECEIVED, PASSENGERS_COMPLETE, CONFIRMED.
     * at: when it was done (null for the passenger list, which follows the real list). manual: operations tick it.
     */
    public record Step(String key, boolean done, Instant at, boolean manual) {}

    public record StepRequest(Boolean done) {}

    /** Empty unless the request is accepted. The passenger list is complete when it holds everybody of the request. */
    static List<Step> steps(GroupRequest r, OfferResponse offer, long passengers) {
        if (r.getStatus() != GroupRequest.Status.ACCEPTED) return List.of();
        int people = GroupDtos.people(r);
        return List.of(new Step("ACCEPTED", true, offer == null ? null : offer.decidedAt(), false),
                new Step("CONTRACT_SENT", r.getContractSentAt() != null, r.getContractSentAt(), true),
                new Step("DEPOSIT_RECEIVED", r.getDepositReceivedAt() != null, r.getDepositReceivedAt(), true),
                new Step("PASSENGERS_COMPLETE", people > 0 && passengers >= people, null, false),
                new Step("CONFIRMED", r.getConfirmedAt() != null, r.getConfirmedAt(), true));
    }

    /** Everybody of the request: adults, seniors, children of the age groups and the single ages of old requests. */
    public static int people(GroupRequest r) {
        GroupRequestExtra x = r.getExtra();
        return r.getAdults() + (x.getSeniors() == null ? 0 : x.getSeniors()) + x.groupChildren() + ages(r.getChildrenAges()).size();
    }

    public record WaitingResponse(long count, Instant oldestAt) {}

    /** Masked passenger for screens: identity tail only, birth year only. */
    public record PassengerView(int position, String firstName, String lastInitial, Integer birthYear, String gender,
                                String identityType, String maskedIdentity, String nationality, String room) {}

    /** D151 one person added by hand: the same checks as a CSV row. birthDate as gg.aa.yyyy or yyyy-aa-gg. */
    public record PassengerOne(String firstName, String lastName, String birthDate, String gender, String tckn, String passport,
                               String nationality, String room) {}

    public record RoomChange(String room) {}

    /** D151 print list: full names and the room only, no identity number, no birth date, no price. */
    public record PrintPassenger(int position, String firstName, String lastName, String room) {}

    public record PrintList(UUID requestId, String organizationName, String destination, LocalDate startDate, LocalDate endDate,
                            Integer rooms, int people, List<PrintPassenger> passengers) {}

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
