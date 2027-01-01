package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.client.OrgInfo;
import com.waylo.carrentalservice.config.CarSettings;
import com.waylo.carrentalservice.domain.*;
import com.waylo.carrentalservice.dto.CarDtos.CityOfferResponse;
import com.waylo.carrentalservice.dto.CarDtos.OfferResponse;
import com.waylo.carrentalservice.dto.CarDtos.PublicBranchResponse;
import com.waylo.carrentalservice.dto.CarDtos.UnavailableResponse;
import com.waylo.carrentalservice.exception.BusinessRuleException;
import com.waylo.carrentalservice.exception.ResourceNotFoundException;
import com.waylo.carrentalservice.repository.*;
import com.waylo.carrentalservice.rules.Availability;
import com.waylo.carrentalservice.rules.FreeWindows;
import com.waylo.carrentalservice.rules.RentalRules;
import com.waylo.carrentalservice.rules.Sellability;
import com.waylo.carrentalservice.util.PlaceSearch;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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

    private static final Logger log = LoggerFactory.getLogger(OfferService.class);
    /** SEARCH-DISCOVERY-CONTRACT 26: at most this many branches per city search. */
    static final int MAX_CITY_BRANCHES = 20;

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
        List<Branch> sellable = sellableBranchesOf(city, new HashMap<>());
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

    /** D120: one branch of the public list (same visibility rule), else 404 BRANCH_NOT_FOUND. */
    @Transactional(readOnly = true)
    public PublicBranchResponse sellableBranch(UUID id) {
        return sellableBranchesOf(null, new HashMap<>()).stream()
                .filter(b -> b.id.equals(id)).findFirst().map(PublicBranchResponse::of)
                .orElseThrow(() -> new com.waylo.carrentalservice.exception.ApiException(
                        org.springframework.http.HttpStatus.NOT_FOUND, "BRANCH_NOT_FOUND", "Branch not found"));
    }

    /** i6-2 (hog): a place may have desks of several companies ("Antalya Havalimanı (AYT)", 2 firma). */
    public static final int MAX_PLACE_BRANCHES = 10;

    /**
     * Offers of a place: every pickup branch with the return branch of the same company from the return list (the same
     * branch first, else that company's desk in the list). A company without a desk at the return place is left out;
     * one-way fees as today. Every id must exist (404), at most 10 per list (422). One id each = the old call.
     */
    @Transactional(readOnly = true)
    public List<OfferResponse> placeOffers(List<UUID> pickupIds, List<UUID> returnIds, LocalDateTime pickupLocal,
                                           LocalDateTime returnLocal, int driverAge) {
        List<Branch[]> pairs = pairs(pickupIds, returnIds);
        List<OfferResponse> out = new ArrayList<>();
        for (Branch[] p : pairs) out.addAll(offers(p[0].id, p[1].id, pickupLocal, returnLocal, driverAge));
        return out;
    }

    @Transactional(readOnly = true)
    public List<UnavailableResponse> placeUnavailable(List<UUID> pickupIds, List<UUID> returnIds, LocalDateTime pickupLocal,
                                                      LocalDateTime returnLocal, int driverAge) {
        List<UnavailableResponse> out = new ArrayList<>();
        for (Branch[] p : pairs(pickupIds, returnIds)) out.addAll(unavailable(p[0].id, p[1].id, pickupLocal, returnLocal, driverAge));
        return out;
    }

    List<Branch[]> pairs(List<UUID> pickupIds, List<UUID> returnIds) {
        List<UUID> ps = pickupIds == null ? List.of() : pickupIds.stream().distinct().toList();
        List<UUID> rs = returnIds == null ? List.of() : returnIds.stream().distinct().toList();
        if (ps.isEmpty() || rs.isEmpty() || ps.size() > MAX_PLACE_BRANCHES || rs.size() > MAX_PLACE_BRANCHES) {
            throw new BusinessRuleException("CAR_PLACE_BRANCHES", "Bir ile 10 arasında alış ve teslim şubesi gönderin.");
        }
        List<Branch> pick = ps.stream().map(id -> branches.findById(id).orElseThrow(() -> new ResourceNotFoundException("Branch not found: " + id))).toList();
        List<Branch> ret = rs.stream().map(id -> branches.findById(id).orElseThrow(() -> new ResourceNotFoundException("Branch not found: " + id))).toList();
        List<Branch[]> out = new ArrayList<>();
        for (Branch p : pick) {
            Branch r = ret.stream().filter(b -> b.id.equals(p.id)).findFirst()
                    .orElseGet(() -> ret.stream().filter(b -> b.organizationId.equals(p.organizationId)).findFirst().orElse(null));
            if (r != null) out.add(new Branch[]{p, r});
        }
        return out;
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
            com.waylo.carrentalservice.rules.SeasonPricing.Price price = RatePrices.of(rates, r, pickupAt, days, oneWayFee);
            result.add(new OfferResponse(pickup.id, ret.id, pickup.organizationId, v.category, v.transmission,
                    v.exampleModel(), v.seatCount, v.fuelType, days, price.dailyRate(), oneWayFee,
                    price.total(), r.currency, r.depositAmount, r.kmLimitPerDay,
                    r.extraKmFee, r.minDriverAge, r.minLicenseYears, authNumber,
                    com.waylo.carrentalservice.dto.CarDtos.lines(price)));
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

    /**
     * Offers of every sellable branch of a city, pickup and return at the same branch (SEARCH-DISCOVERY-CONTRACT 26).
     * Each branch uses exactly the rules of {@link #offers}; a branch that rejects the request is skipped, and when every
     * branch rejects it the first rejection is rethrown (same 400 as the branch endpoint).
     */
    @Transactional(readOnly = true)
    public List<CityOfferResponse> cityOffers(String city, LocalDateTime pickupLocal, LocalDateTime returnLocal,
                                              int driverAge) {
        if (PlaceSearch.fold(city) == null) return List.of();
        Map<UUID, Optional<OrgInfo>> orgs = new HashMap<>();
        List<Branch> list = sellableBranchesOf(city, orgs);
        if (list.size() > MAX_CITY_BRANCHES) {
            log.warn("City offer search for '{}' cut from {} to {} branches", city, list.size(), MAX_CITY_BRANCHES);
            list = list.subList(0, MAX_CITY_BRANCHES);
        }
        List<CityOfferResponse> result = new ArrayList<>();
        BusinessRuleException firstRejection = null;
        int accepted = 0;
        for (Branch b : list) {
            List<OfferResponse> branchOffers;
            try {
                branchOffers = offers(b.id, b.id, pickupLocal, returnLocal, driverAge);
            } catch (BusinessRuleException e) {
                if (firstRejection == null) firstRejection = e;
                continue;
            }
            accepted++;
            String company = orgs.getOrDefault(b.organizationId, Optional.empty()).map(OrgInfo::name)
                    .filter(n -> !n.isBlank()).orElse(b.name);
            for (OfferResponse o : branchOffers) result.add(CityOfferResponse.of(o, b.name, b.address, company));
        }
        if (accepted == 0 && firstRejection != null) throw firstRejection;
        result.sort(Comparator.comparing(CityOfferResponse::totalAmount)
                .thenComparing(o -> Objects.toString(PlaceSearch.fold(o.companyName()), ""))
                .thenComparing(o -> Objects.toString(PlaceSearch.fold(o.branchName()), "")));
        return result;
    }

    /** Active branches of sellable organizations, optionally in one (folded) city; orgs caches the auth lookups. */
    private List<Branch> sellableBranchesOf(String city, Map<UUID, Optional<OrgInfo>> orgs) {
        LocalDate today = LocalDate.now(clock.withZone(CarSettings.ZONE));
        Map<UUID, Boolean> orgOk = new HashMap<>();
        String wantedCity = PlaceSearch.fold(city);
        return branches.findActive().stream()
                .filter(b -> wantedCity == null || wantedCity.equals(PlaceSearch.fold(b.city)))
                .filter(b -> orgOk.computeIfAbsent(b.organizationId, id ->
                        orgSellable(orgs.computeIfAbsent(id, auth::lookupOrEmpty), id, today)))
                .toList();
    }

    private boolean orgSellable(Optional<OrgInfo> org, UUID orgId, LocalDate on) {
        return org.filter(o -> Sellability.orgSellable(o,
                documents.findByOrganizationIdAndVehicleIdIsNull(orgId), on, settings.individualPartnersEnabled())).isPresent();
    }
}
