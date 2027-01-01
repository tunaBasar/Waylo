package com.waylo.carrentalservice.controller;

import com.waylo.carrentalservice.domain.OneWayRoute;
import com.waylo.carrentalservice.dto.ApiResponse;
import com.waylo.carrentalservice.dto.CarDtos.PublicBranchResponse;
import com.waylo.carrentalservice.repository.OneWayRouteRepository;
import com.waylo.carrentalservice.service.OfferService;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * i6 (01.01.2027): where a car picked up at this branch can be returned. The same branch always; another branch of the same
 * company only where the company set a one-way fee (Tek yön), with that fee. An empty list of one-way options means "this
 * company takes the car back only at the pickup branch". Only sellable branches (the rule of /api/car-branches).
 */
@RestController
public class CarReturnOptionsController {

    public record ReturnOption(PublicBranchResponse branch, BigDecimal oneWayFee, String currency) { }
    public record ReturnOptions(UUID pickupBranchId, List<ReturnOption> oneWay) { }

    private final OfferService offers;
    private final OneWayRouteRepository routes;

    public CarReturnOptionsController(OfferService offers, OneWayRouteRepository routes) {
        this.offers = offers;
        this.routes = routes;
    }

    @GetMapping("/api/car-branches/{id}/returns")
    @Transactional(readOnly = true)
    public ApiResponse<ReturnOptions> returns(@PathVariable UUID id) {
        PublicBranchResponse pickup = offers.sellableBranch(id);
        Map<UUID, PublicBranchResponse> sellable = offers.sellableBranches(null, null).stream()
                .collect(Collectors.toMap(PublicBranchResponse::id, Function.identity(), (a, b) -> a));
        List<ReturnOption> out = routes.findByOrganizationId(pickup.organizationId()).stream()
                .filter(r -> r.fromBranchId.equals(id) && !r.toBranchId.equals(id) && sellable.containsKey(r.toBranchId))
                .map((OneWayRoute r) -> new ReturnOption(sellable.get(r.toBranchId), r.fee, r.currency))
                .sorted(Comparator.comparing((ReturnOption o) -> o.branch().city()).thenComparing(o -> o.branch().name()))
                .toList();
        return ApiResponse.of(new ReturnOptions(id, out));
    }
}
