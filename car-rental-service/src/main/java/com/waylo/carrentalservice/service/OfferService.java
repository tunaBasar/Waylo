package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.client.OrgInfo;
import com.waylo.carrentalservice.config.CarSettings;
import com.waylo.carrentalservice.domain.*;
import com.waylo.carrentalservice.dto.CarDtos.OfferResponse;
import com.waylo.carrentalservice.dto.CarDtos.PublicBranchResponse;
import com.waylo.carrentalservice.dto.CarDtos.UnavailableResponse;
import com.waylo.carrentalservice.exception.ResourceNotFoundException;
import com.waylo.carrentalservice.repository.*;
import com.waylo.carrentalservice.rules.Availability;
import com.waylo.carrentalservice.rules.FreeWindows;
import com.waylo.carrentalservice.rules.RentalRules;
import com.waylo.carrentalservice.rules.Sellability;
import com.waylo.carrentalservice.util.PlaceSearch;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

/** Public catalogue: sellable branches and offers, computed at query time. */
@Service
public class OfferService {

    private final AuthGateway auth;
    private final CarSettings settings;
    private final Clock clock;
    private final BranchRepository branches;
    private final VehicleRepository vehicles;
    private final CategoryRateRepository rates;
    private final OneWayRouteRepository routes;
    private final CarDocumentRepository documents;
    private final RentalRepository rentals;

    public OfferService(AuthGateway auth, CarSettings settings, Clock clock, BranchRepository branches,
                        VehicleRepository vehicles, CategoryRateRepository rates, OneWayRouteRepository routes,
                        CarDocumentRepository documents, RentalRepository rentals) {
        this.auth = auth;
        this.settings = settings;
        this.clock = clock;
        this.branches = branches;
        this.vehicles = vehicles;
        this.rates = rates;
        this.routes = routes;
        this.documents = documents;
        this.rentals = rentals;
    }

    @Transactional(readOnly = true)
    public List<PublicBranchResponse> sellableBranches(String city, String q) {
        LocalDate today = LocalDate.now(clock.withZone(CarSettings.ZONE));
        Map<UUID, Boolean> orgOk = new HashMap<>();
        String wantedCity = PlaceSearch.fold(city);
        List<Branch> sellable = branches.findActive().stream()
                .filter(b -> wantedCity == null || wantedCity.equals(PlaceSearch.fold(b.city)))
                .filter(b -> orgOk.computeIfAbsent(b.organizationId, id -> orgSellable(id, today)))
                .toList();
        if (PlaceSearch.fold(q) == null) {
            return sellable.stream().map(PublicBranchResponse::of).toList();
        }
        return sellable.stream()
                .map(b -> Map.entry(PlaceSearch.bestRank(q, List.of(b.city, b.name)), b))
                .filter(e -> e.getKey() != PlaceSearch.NO_MATCH)
                .sorted(Comparator.<Map.Entry<Integer, Branch>>comparingInt(Map.Entry::getKey)
                        .thenComparing(e -> Objects.toString(PlaceSearch.fold(e.getValue().city), ""))
                        .thenComparing(e -> Objects.toString(PlaceSearch.fold(e.getValue().name), "")))
                .map(e -> PublicBranchResponse.of(e.getValue())).toList();
    }

    @Transactional(readOnly = true)
    public List<OfferResponse> offers(UUID pickupBranchId, UUID returnBranchId, LocalDateTime pickupLocal,
                                      LocalDateTime returnLocal, int driverAge) {
        Branch pickup = branches.findById(pickupBranchId)
                .orElseThrow(() -> new ResourceNotFoundException("Branch not found: " + pickupBranchId));
        Branch ret = branches.findById(returnBranchId)
                .orElseThrow(() -> new ResourceNotFoundException("Branch not found: " + returnBranchId));
        Instant pickupAt = RentalRules.toInstant(pickupLocal);
        Instant returnAt = RentalRules.toInstant(returnLocal);
        int days = RentalRules.validateTimes(clock.instant(), pickupLocal, returnLocal, pickupAt, returnAt,
                pickup.openTime, pickup.closeTime, ret.openTime, ret.closeTime);
        if (!pickup.active || !ret.active || !pickup.organizationId.equals(ret.organizationId)) return List.of();
        LocalDate returnDate = returnLocal.toLocalDate();
        Optional<OrgInfo> org = auth.lookupOrEmpty(pickup.organizationId);
        if (org.isEmpty() || !Sellability.orgSellable(org.get(),
                documents.findByOrganizationIdAndVehicleIdIsNull(pickup.organizationId), returnDate,
                settings.individualPartnersEnabled())) return List.of();

        java.math.BigDecimal oneWayFee = java.math.BigDecimal.ZERO.setScale(2);
        String routeCurrency = null;
        if (!pickup.id.equals(ret.id)) {
            Optional<OneWayRoute> route = routes.findByFromBranchIdAndToBranchId(pickup.id, ret.id);
            if (route.isEmpty()) return List.of();
            oneWayFee = route.get().fee;
            routeCurrency = route.get().currency;
        }
        String authNumber = org.get().individual() ? null
                : Sellability.effective(documents.findByOrganizationIdAndVehicleIdIsNull(pickup.organizationId),
                        DocumentType.RENTAL_AUTHORIZATION).map(d -> d.documentNumber).orElse(null);

        List<Vehicle> fleet = vehicles.findByOrganizationIdAndActiveTrueOrderById(pickup.organizationId);
        Map<UUID, List<CarDocument>> docs = documents.findByVehicleIdIn(fleet.stream().map(v -> v.id).toList())
                .stream().collect(Collectors.groupingBy(d -> d.vehicleId));
        Map<UUID, List<Rental>> blocking = rentals.findBlocking(fleet.stream().map(v -> v.id).toList(), clock.instant())
                .stream().collect(Collectors.groupingBy(r -> r.vehicleId));

        Map<String, Vehicle> firstFree = new LinkedHashMap<>();
        for (Vehicle v : fleet) {
            if (!Sellability.missingVehicleDocuments(docs.getOrDefault(v.id, List.of()), returnDate).isEmpty()) continue;
            if (!Availability.isFree(v, blocking.getOrDefault(v.id, List.of()), pickupAt, returnAt, pickup.id, ret.id)) continue;
            firstFree.putIfAbsent(v.category + "/" + v.transmission, v);
        }
        List<OfferResponse> result = new ArrayList<>();
        for (Vehicle v : firstFree.values()) {
            Optional<CategoryRate> rate = rates.findByBranchIdAndCategoryAndTransmission(pickup.id, v.category, v.transmission);
            if (rate.isEmpty() || driverAge < rate.get().minDriverAge) continue;
            CategoryRate r = rate.get();
            if (routeCurrency != null && !routeCurrency.equals(r.currency)) continue;
            result.add(new OfferResponse(pickup.id, ret.id, pickup.organizationId, v.category, v.transmission,
                    v.exampleModel(), v.seatCount, v.fuelType, days, r.dailyRate, oneWayFee,
                    RentalRules.total(days, r.dailyRate, oneWayFee), r.currency, r.depositAmount, r.kmLimitPerDay,
                    r.extraKmFee, r.minDriverAge, r.minLicenseYears, authNumber));
        }
        return result;
    }

    /**
     * Categories of the branch's organization that have a rate and at least one sellable unit but cannot be offered for the
     * requested period (UX-FIXES-CONTRACT 8): FULLY_BOOKED (with the nearest free dates) or DRIVER_TOO_YOUNG.
     */
    @Transactional(readOnly = true)
    public List<UnavailableResponse> unavailable(UUID pickupBranchId, UUID returnBranchId, LocalDateTime pickupLocal,
                                                 LocalDateTime returnLocal, int driverAge) {
        Branch pickup = branches.findById(pickupBranchId)
                .orElseThrow(() -> new ResourceNotFoundException("Branch not found: " + pickupBranchId));
        Branch ret = branches.findById(returnBranchId)
                .orElseThrow(() -> new ResourceNotFoundException("Branch not found: " + returnBranchId));
        Instant pickupAt = RentalRules.toInstant(pickupLocal);
        Instant returnAt = RentalRules.toInstant(returnLocal);
        RentalRules.validateTimes(clock.instant(), pickupLocal, returnLocal, pickupAt, returnAt,
                pickup.openTime, pickup.closeTime, ret.openTime, ret.closeTime);
        if (!pickup.active || !ret.active || !pickup.organizationId.equals(ret.organizationId)) return List.of();
        LocalDate returnDate = returnLocal.toLocalDate();
        Optional<OrgInfo> org = auth.lookupOrEmpty(pickup.organizationId);
        if (org.isEmpty() || !Sellability.orgSellable(org.get(),
                documents.findByOrganizationIdAndVehicleIdIsNull(pickup.organizationId), returnDate,
                settings.individualPartnersEnabled())) return List.of();
        String routeCurrency = null;
        if (!pickup.id.equals(ret.id)) {
            Optional<OneWayRoute> route = routes.findByFromBranchIdAndToBranchId(pickup.id, ret.id);
            if (route.isEmpty()) return List.of();
            routeCurrency = route.get().currency;
        }

        List<Vehicle> fleet = vehicles.findByOrganizationIdAndActiveTrueOrderById(pickup.organizationId);
        Map<UUID, List<CarDocument>> docs = documents.findByVehicleIdIn(fleet.stream().map(v -> v.id).toList())
                .stream().collect(Collectors.groupingBy(d -> d.vehicleId));
        Map<UUID, List<Rental>> blocking = rentals.findBlocking(fleet.stream().map(v -> v.id).toList(), clock.instant())
                .stream().collect(Collectors.groupingBy(r -> r.vehicleId));

        Map<String, List<Vehicle>> sellable = new LinkedHashMap<>();
        for (Vehicle v : fleet) {
            if (!Sellability.missingVehicleDocuments(docs.getOrDefault(v.id, List.of()), returnDate).isEmpty()) continue;
            sellable.computeIfAbsent(v.category + "/" + v.transmission, k -> new ArrayList<>()).add(v);
        }
        List<UnavailableResponse> result = new ArrayList<>();
        for (List<Vehicle> units : sellable.values()) {
            Vehicle first = units.get(0);
            Optional<CategoryRate> rate = rates.findByBranchIdAndCategoryAndTransmission(pickup.id, first.category, first.transmission);
            if (rate.isEmpty()) continue;
            CategoryRate r = rate.get();
            if (routeCurrency != null && !routeCurrency.equals(r.currency)) continue;
            java.util.function.BiPredicate<LocalDateTime, LocalDateTime> free = (from, until) -> {
                Instant f = RentalRules.toInstant(from);
                Instant u = RentalRules.toInstant(until);
                return units.stream().anyMatch(v -> Availability.isFree(v, blocking.getOrDefault(v.id, List.of()), f, u, pickup.id, ret.id));
            };
            boolean tooYoung = driverAge < r.minDriverAge;
            if (!tooYoung && free.test(pickupLocal, returnLocal)) continue; // this one is a normal offer
            if (tooYoung) {
                result.add(new UnavailableResponse(first.category, first.transmission, first.exampleModel(), first.seatCount,
                        first.fuelType, r.dailyRate, r.currency, "DRIVER_TOO_YOUNG", r.minDriverAge, null, null));
            } else {
                Optional<FreeWindows.Window> w = FreeWindows.find(pickupLocal, returnLocal, free);
                result.add(new UnavailableResponse(first.category, first.transmission, first.exampleModel(), first.seatCount,
                        first.fuelType, r.dailyRate, r.currency, "FULLY_BOOKED", null,
                        w.map(FreeWindows.Window::from).orElse(null), w.map(FreeWindows.Window::until).orElse(null)));
            }
        }
        return result;
    }

    private boolean orgSellable(UUID orgId, LocalDate on) {
        return auth.lookupOrEmpty(orgId).filter(o -> Sellability.orgSellable(o,
                documents.findByOrganizationIdAndVehicleIdIsNull(orgId), on, settings.individualPartnersEnabled())).isPresent();
    }
}
