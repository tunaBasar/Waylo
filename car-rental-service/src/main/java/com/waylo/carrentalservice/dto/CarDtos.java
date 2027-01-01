package com.waylo.carrentalservice.dto;

import com.waylo.carrentalservice.domain.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

/** Request and response records of the car rental API. */
public final class CarDtos {

    private CarDtos() { }

    // ---- requests ----

    public record BranchRequest(@NotBlank @Size(max = 150) String name, @NotBlank @Size(max = 100) String city,
                                @NotBlank @Size(max = 300) String address, @Size(max = 40) String phone,
                                @NotNull LocalTime openTime, @NotNull LocalTime closeTime, Boolean active) { }

    public record VehicleRequest(@NotNull UUID homeBranchId, @NotBlank @Size(max = 20) String plateNumber,
                                 @NotBlank @Size(max = 100) String brand, @NotBlank @Size(max = 100) String model,
                                 @Min(1980) @Max(2100) int year, @NotNull CarCategory category,
                                 @NotNull Transmission transmission, @NotNull FuelType fuelType,
                                 @Min(1) @Max(20) int seatCount, Boolean active) { }

    public record RateItem(@NotNull UUID branchId, @NotNull CarCategory category, @NotNull Transmission transmission,
                           @NotBlank @Pattern(regexp = "[A-Z]{3}") String currency,
                           @NotNull @DecimalMin(value = "0.01") BigDecimal dailyRate,
                           @NotNull @DecimalMin("0.00") BigDecimal depositAmount,
                           @Min(1) Integer kmLimitPerDay, @DecimalMin("0.00") BigDecimal extraKmFee,
                           @Min(18) @Max(99) int minDriverAge, @Min(0) @Max(50) int minLicenseYears) { }

    public record RatesRequest(@NotNull @Valid List<@Valid RateItem> items) { }

    public record RouteItem(@NotNull UUID fromBranchId, @NotNull UUID toBranchId,
                            @NotNull @DecimalMin("0.00") BigDecimal fee,
                            @NotBlank @Pattern(regexp = "[A-Z]{3}") String currency) { }

    public record RoutesRequest(@NotNull @Valid List<@Valid RouteItem> routes) { }

    public record RejectRequest(@NotBlank @Size(max = 500) String reason) { }

    public record HoldRequest(@NotNull UUID pickupBranchId, @NotNull UUID returnBranchId, @NotNull CarCategory category,
                              @NotNull Transmission transmission, @NotNull LocalDateTime pickupAt,
                              @NotNull LocalDateTime returnAt, @Min(18) @Max(99) int driverAge,
                              @NotNull UUID principalUserId, @NotBlank @Size(max = 100) String idempotencyKey,
                              @Size(max = 100) String orderCorrelationId) { }

    // ---- responses ----

    public record BranchResponse(UUID id, UUID organizationId, String name, String city, String address, String phone,
                                 LocalTime openTime, LocalTime closeTime, boolean active,
                                 Instant createdAt, Instant updatedAt) {
        public static BranchResponse of(Branch b) {
            return new BranchResponse(b.id, b.organizationId, b.name, b.city, b.address, b.phone,
                    b.openTime, b.closeTime, b.active, b.createdAt, b.updatedAt);
        }
    }

    public record PublicBranchResponse(UUID id, UUID organizationId, String name, String city, String address,
                                       LocalTime openTime, LocalTime closeTime) {
        public static PublicBranchResponse of(Branch b) {
            return new PublicBranchResponse(b.id, b.organizationId, b.name, b.city, b.address, b.openTime, b.closeTime);
        }
    }

    public record VehicleResponse(UUID id, UUID organizationId, UUID homeBranchId, String plateNumber, String brand,
                                  String model, int year, CarCategory category, Transmission transmission,
                                  FuelType fuelType, int seatCount, boolean active, boolean sellable,
                                  List<DocumentType> missingDocuments, Instant createdAt, Instant updatedAt) {
        public static VehicleResponse of(Vehicle v, boolean sellable, List<DocumentType> missing) {
            return new VehicleResponse(v.id, v.organizationId, v.homeBranchId, v.plateNumber, v.brand, v.model, v.year,
                    v.category, v.transmission, v.fuelType, v.seatCount, v.active, sellable, missing,
                    v.createdAt, v.updatedAt);
        }
    }

    public record RateResponse(UUID id, UUID organizationId, UUID branchId, CarCategory category,
                               Transmission transmission, String currency, BigDecimal dailyRate,
                               BigDecimal depositAmount, Integer kmLimitPerDay, BigDecimal extraKmFee,
                               int minDriverAge, int minLicenseYears) {
        public static RateResponse of(CategoryRate r) {
            return new RateResponse(r.id, r.organizationId, r.branchId, r.category, r.transmission, r.currency,
                    r.dailyRate, r.depositAmount, r.kmLimitPerDay, r.extraKmFee, r.minDriverAge, r.minLicenseYears);
        }
    }

    public record RouteResponse(UUID id, UUID organizationId, UUID fromBranchId, UUID toBranchId, BigDecimal fee,
                                String currency) {
        public static RouteResponse of(OneWayRoute r) {
            return new RouteResponse(r.id, r.organizationId, r.fromBranchId, r.toBranchId, r.fee, r.currency);
        }
    }

    public record DocumentResponse(UUID id, UUID organizationId, UUID vehicleId, DocumentType type,
                                   String documentNumber, LocalDate validUntil, DocumentStatus status,
                                   String rejectReason, UUID reviewedBy, Instant reviewedAt, String fileName,
                                   String contentType, long sizeBytes, UUID uploadedBy,
                                   Instant createdAt, Instant updatedAt) {
        public static DocumentResponse of(CarDocument d) {
            return new DocumentResponse(d.id, d.organizationId, d.vehicleId, d.type, d.documentNumber, d.validUntil,
                    d.status, d.rejectReason, d.reviewedBy, d.reviewedAt, d.fileName, d.contentType, d.sizeBytes,
                    d.uploadedBy, d.createdAt, d.updatedAt);
        }
    }

    /**
     * A rental as the API answers it. Built only through {@link Builder} ({@link #of}, {@link #toBuilder}), never by position:
     * a new field is one component, one builder field and one line in build() and toBuilder(), so lanes stop colliding.
     */
    public record RentalResponse(UUID id, UUID organizationId, UUID customerId, UUID vehicleId, UUID pickupBranchId,
                                 UUID returnBranchId, CarCategory category, Transmission transmission,
                                 LocalDateTime pickupAt, LocalDateTime returnAt, int chargeableDays,
                                 BigDecimal dailyRate, BigDecimal oneWayFee, BigDecimal totalAmount, String currency,
                                 BigDecimal depositAmount, Integer kmLimitPerDay, int driverAge, RentalStatus status,
                                 Instant holdExpiresAt, Instant createdAt, Instant updatedAt,
                                 DriverLicenceSummary driverLicence, boolean licencePending, Instant licenceDeadlineAt,
                                 String cancelReason, RentalProvider provider, String orderCorrelationId, List<PriceLine> priceLines,
                                 /** Partner list only: the phone of the customer's profile, read from crm when shown (never stored). */
                                 String customerPhone,
                                 /** Car return lane 2 C: picked up ("Araçta") and return recorded ("Tamamlandı"). */
                                 Instant pickedUpAt, boolean returnRecorded) {

        public static RentalResponse of(Rental r) {
            Builder b = new Builder();
            b.id = r.id; b.organizationId = r.organizationId; b.customerId = r.customerId; b.vehicleId = r.vehicleId;
            b.pickupBranchId = r.pickupBranchId; b.returnBranchId = r.returnBranchId; b.category = r.category;
            b.transmission = r.transmission; b.pickupAt = local(r.pickupAt); b.returnAt = local(r.returnAt);
            b.chargeableDays = r.chargeableDays; b.dailyRate = r.dailyRate; b.oneWayFee = r.oneWayFee;
            b.totalAmount = r.totalAmount; b.currency = r.currency; b.depositAmount = r.depositAmount;
            b.kmLimitPerDay = r.kmLimitPerDay; b.driverAge = r.driverAge; b.status = r.status;
            b.holdExpiresAt = r.holdExpiresAt; b.createdAt = r.createdAt; b.updatedAt = r.updatedAt;
            b.licencePending = r.licencePending; b.licenceDeadlineAt = r.licenceDeadlineAt; b.cancelReason = r.cancelReason;
            b.orderCorrelationId = r.orderCorrelationId; b.priceLines = CarDtos.priceLines(r); b.pickedUpAt = r.pickedUpAt;
            return b.build();
        }

        public Builder toBuilder() {
            Builder b = new Builder();
            b.id = id; b.organizationId = organizationId; b.customerId = customerId; b.vehicleId = vehicleId;
            b.pickupBranchId = pickupBranchId; b.returnBranchId = returnBranchId; b.category = category;
            b.transmission = transmission; b.pickupAt = pickupAt; b.returnAt = returnAt; b.chargeableDays = chargeableDays;
            b.dailyRate = dailyRate; b.oneWayFee = oneWayFee; b.totalAmount = totalAmount; b.currency = currency;
            b.depositAmount = depositAmount; b.kmLimitPerDay = kmLimitPerDay; b.driverAge = driverAge; b.status = status;
            b.holdExpiresAt = holdExpiresAt; b.createdAt = createdAt; b.updatedAt = updatedAt; b.driverLicence = driverLicence;
            b.licencePending = licencePending; b.licenceDeadlineAt = licenceDeadlineAt; b.cancelReason = cancelReason;
            b.provider = provider; b.orderCorrelationId = orderCorrelationId; b.priceLines = priceLines;
            b.customerPhone = customerPhone;
            b.pickedUpAt = pickedUpAt; b.returnRecorded = returnRecorded;
            return b;
        }

        public RentalResponse withDriverLicence(DriverLicenceSummary summary) {
            Builder b = toBuilder();
            b.driverLicence = summary;
            return b.build();
        }

        /** DECISIONS-3112 6.5: the rental detail names the company (seller box and order documents). */
        public RentalResponse withProvider(RentalProvider p) {
            Builder b = toBuilder();
            b.provider = p;
            return b.build();
        }

        public RentalResponse withCustomerPhone(String phone) {
            Builder b = toBuilder();
            b.customerPhone = phone;
            return b.build();
        }

        /** Lane 2 C: the company recorded the return ("Tamamlandı"); pickedUpAt without it is "Araçta". */
        public RentalResponse withReturnRecorded(boolean recorded) {
            Builder b = toBuilder();
            b.returnRecorded = recorded;
            return b.build();
        }

        /** Mutable copy of every component; the only place that calls the canonical constructor. */
        public static final class Builder {
            public UUID id, organizationId, customerId, vehicleId, pickupBranchId, returnBranchId;
            public CarCategory category;
            public Transmission transmission;
            public LocalDateTime pickupAt, returnAt;
            public int chargeableDays, driverAge;
            public BigDecimal dailyRate, oneWayFee, totalAmount, depositAmount;
            public String currency, cancelReason, orderCorrelationId;
            public Integer kmLimitPerDay;
            public RentalStatus status;
            public Instant holdExpiresAt, createdAt, updatedAt, licenceDeadlineAt;
            public DriverLicenceSummary driverLicence;
            public boolean licencePending;
            public RentalProvider provider;
            public List<PriceLine> priceLines;
            public String customerPhone;
            public Instant pickedUpAt;
            public boolean returnRecorded;

            public RentalResponse build() {
                return new RentalResponse(id, organizationId, customerId, vehicleId, pickupBranchId, returnBranchId, category,
                        transmission, pickupAt, returnAt, chargeableDays, dailyRate, oneWayFee, totalAmount, currency,
                        depositAmount, kmLimitPerDay, driverAge, status, holdExpiresAt, createdAt, updatedAt, driverLicence,
                        licencePending, licenceDeadlineAt, cancelReason, provider, orderCorrelationId, priceLines,
                        customerPhone,
                        pickedUpAt, returnRecorded);
            }
        }
    }

    /**
     * Company of a rental: name from auth, rental authorization number (null for individual partners or without a valid
     * document) and the extra km fee of the branch's current rate (the rental does not keep its own copy).
     */
    public record RentalProvider(String companyName, String authorizationNumber, BigDecimal currentExtraKmFee) {}

    /** What a partner may see of the renter's licence: no photos, no birth date. Null in customer views. */
    public record DriverLicenceSummary(String status, String licenceClass, java.time.LocalDate expiryDate,
                                       String fullName, Instant verifiedAt) {
        /** Rental snapshot first (taken at the hold gate, so APPROVED), the current record only for older rentals. */
        public static DriverLicenceSummary of(Rental r, DriverLicence current) {
            if (r.licencePending) {
                // DECISIONS-3112 2.4: "Ehliyet onayı bekleniyor"; class and expiry stay hidden until approval, the name from
                // the licence form is shown so the company knows who comes (feedback 2027-01-01 s2)
                return new DriverLicenceSummary("PENDING", null, null, current != null ? current.fullName : null, null);
            }
            if (r.licenceClass != null) {
                return new DriverLicenceSummary("APPROVED", r.licenceClass, r.licenceExpiryDate,
                        r.licenceFullName != null ? r.licenceFullName : current != null ? current.fullName : null,
                        r.licenceVerifiedAt);
            }
            if (current == null) return null;
            return new DriverLicenceSummary(current.status.name(), current.licenceClass, current.expiryDate,
                    current.fullName, current.reviewedAt);
        }
    }

    public record PartnerStatus(boolean sellable, List<DocumentType> missingOrgDocuments, boolean individualGateOpen) { }

    public record AdminVehicleResponse(UUID id, UUID organizationId, UUID homeBranchId, String plateNumber,
                                       String brand, String model, int year, CarCategory category,
                                       Transmission transmission, FuelType fuelType, int seatCount, boolean active,
                                       String organizationName, String homeBranchName, boolean sellable,
                                       List<DocumentType> missingDocuments, boolean sellabilityKnown) {
        public static AdminVehicleResponse of(Vehicle v, String orgName, String branchName,
                                               boolean sellable, List<DocumentType> missing) {
            return of(v, orgName, branchName, sellable, missing, true);
        }

        /**
         * {@code sellabilityKnown=false} (F59): the organization lookup failed (auth-service restarting or down), so
         * "not sellable" is a guess; the admin list then says "Durum bilinmiyor" instead of "Kiralanamaz".
         */
        public static AdminVehicleResponse of(Vehicle v, String orgName, String branchName,
                                               boolean sellable, List<DocumentType> missing, boolean sellabilityKnown) {
            return new AdminVehicleResponse(v.id, v.organizationId, v.homeBranchId, v.plateNumber, v.brand, v.model,
                    v.year, v.category, v.transmission, v.fuelType, v.seatCount, v.active,
                    orgName, branchName, sellable, missing, sellabilityKnown);
        }
    }

    public record AdminDocumentResponse(UUID id, UUID organizationId, UUID vehicleId, DocumentType type,
                                       String documentNumber, LocalDate validUntil, DocumentStatus status,
                                       String rejectReason, UUID reviewedBy, Instant reviewedAt,
                                       String fileName, String contentType, long sizeBytes, UUID uploadedBy,
                                       Instant createdAt, Instant updatedAt,
                                       String organizationName, String legalType, String vehicleLabel,
                                       /** w1: auth-service answered without this organization: "Silinmiş işletme" */ boolean organizationDeleted) {
        public static AdminDocumentResponse of(DocumentResponse dr, String orgName, String legalType, String vehicleLabel, boolean organizationDeleted) {
            return new AdminDocumentResponse(dr.id(), dr.organizationId(), dr.vehicleId(), dr.type(),
                    dr.documentNumber(), dr.validUntil(), dr.status(), dr.rejectReason(), dr.reviewedBy(),
                    dr.reviewedAt(), dr.fileName(), dr.contentType(), dr.sizeBytes(), dr.uploadedBy(),
                    dr.createdAt(), dr.updatedAt(), orgName, legalType, vehicleLabel, organizationDeleted);
        }
    }

    public record OfferResponse(UUID pickupBranchId, UUID returnBranchId, UUID organizationId, CarCategory category,
                                Transmission transmission, String exampleModel, int seatCount, FuelType fuelType,
                                int chargeableDays, BigDecimal dailyRate, BigDecimal oneWayFee, BigDecimal totalAmount,
                                String currency, BigDecimal depositAmount, Integer kmLimitPerDay,
                                BigDecimal extraKmFee, int minDriverAge, int minLicenseYears,
                                String authorizationDocumentNumber, List<PriceLine> priceLines) { }

    /** An offer of the city search (SEARCH-DISCOVERY-CONTRACT 26): every OfferResponse field plus branch and company. */
    public record CityOfferResponse(UUID pickupBranchId, UUID returnBranchId, UUID organizationId, CarCategory category,
                                    Transmission transmission, String exampleModel, int seatCount, FuelType fuelType,
                                    int chargeableDays, BigDecimal dailyRate, BigDecimal oneWayFee, BigDecimal totalAmount,
                                    String currency, BigDecimal depositAmount, Integer kmLimitPerDay,
                                    BigDecimal extraKmFee, int minDriverAge, int minLicenseYears,
                                    String authorizationDocumentNumber, String branchName, String branchAddress,
                                    String companyName, List<PriceLine> priceLines) {
        public static CityOfferResponse of(OfferResponse o, String branchName, String branchAddress, String companyName) {
            return new CityOfferResponse(o.pickupBranchId(), o.returnBranchId(), o.organizationId(), o.category(),
                    o.transmission(), o.exampleModel(), o.seatCount(), o.fuelType(), o.chargeableDays(), o.dailyRate(),
                    o.oneWayFee(), o.totalAmount(), o.currency(), o.depositAmount(), o.kmLimitPerDay(), o.extraKmFee(),
                    o.minDriverAge(), o.minLicenseYears(), o.authorizationDocumentNumber(), branchName, branchAddress,
                    companyName, o.priceLines());
        }
    }

    /** A category of the branch's organization that cannot be offered for the requested period (UX-FIXES-CONTRACT 8). */
    public record UnavailableResponse(CarCategory category, Transmission transmission, String exampleModel, int seatCount,
                                      FuelType fuelType, BigDecimal dailyRate, String currency, String reason,
                                      Integer minDriverAge, LocalDateTime freeFrom, LocalDateTime freeUntil) { }

    public record HoldDto(UUID holdId, UUID organizationId, UUID pickupBranchId, UUID returnBranchId,
                          CarCategory category, Transmission transmission, String exampleModel,
                          LocalDateTime pickupAt, LocalDateTime returnAt, int chargeableDays, String currency,
                          BigDecimal totalAmount, BigDecimal depositAmount, Integer kmLimitPerDay,
                          RentalStatus status, Instant expiresAt, BigDecimal dailyRate, List<PriceLine> priceLines) { }

    /** D125: one run of equal rental days; season null = the default price of the rate. */
    public record PriceLine(int days, BigDecimal dailyRate, String season) {
        public static PriceLine of(com.waylo.carrentalservice.rules.SeasonPricing.PriceLine l) {
            return new PriceLine(l.days(), l.dailyRate(), l.season());
        }
    }

    public static List<PriceLine> lines(com.waylo.carrentalservice.rules.SeasonPricing.Price p) {
        return p.lines().stream().map(PriceLine::of).toList();
    }

    /** Stored lines of the rental (V15); a rental before V15 has one line of its daily rate. */
    public static List<PriceLine> priceLines(Rental r) {
        if (r.priceLines == null || r.priceLines.isEmpty()) {
            return List.of(new PriceLine(r.chargeableDays, r.dailyRate, null));
        }
        return r.priceLines.stream().map(m -> new PriceLine(((Number) m.get("days")).intValue(),
                new BigDecimal(String.valueOf(m.get("dailyRate"))).setScale(2, java.math.RoundingMode.HALF_UP),
                (String) m.get("season"))).toList();
    }

    /** Form stored in rentals.price_lines. */
    public static List<java.util.Map<String, Object>> toStored(com.waylo.carrentalservice.rules.SeasonPricing.Price p) {
        return p.lines().stream().map(l -> {
            java.util.Map<String, Object> m = new java.util.LinkedHashMap<>();
            m.put("days", l.days());
            m.put("dailyRate", l.dailyRate());
            m.put("season", l.season());
            return m;
        }).toList();
    }

    public static LocalDateTime local(Instant i) {
        return LocalDateTime.ofInstant(i, com.waylo.carrentalservice.config.CarSettings.ZONE);
    }
}
