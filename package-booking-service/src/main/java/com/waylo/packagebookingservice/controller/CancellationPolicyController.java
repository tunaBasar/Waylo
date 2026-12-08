package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.service.CancellationPolicyResolver;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Public read of the platform cancellation rule per vertical (USER-DECISIONS-0812 section 1.4). Web and mobile show
 * the rule before booking from this, so no number is hard-coded in the clients. Hotels use the rate plan policy.
 */
@RestController
public class CancellationPolicyController {

    public record VerticalPolicy(String policy, Integer freeHoursBefore, String note) {
        public VerticalPolicy(String policy, Integer freeHoursBefore) {
            this(policy, freeHoursBefore, null);
        }
    }

    /** DUFFEL flights (DUFFEL-ADAPTER-CONTRACT.md 3.5): the airline's fare rules, refund through a two-step quote. */
    static final String AIRLINE_RULES_NOTE = "Havayolunun ücret kuralları geçerlidir";

    private final CancellationPolicyResolver resolver;

    public CancellationPolicyController(CancellationPolicyResolver resolver) {
        this.resolver = resolver;
    }

    @GetMapping("/api/cancellation-policies")
    public ResponseEntity<ApiResponse<Map<String, VerticalPolicy>>> policies() {
        Map<String, VerticalPolicy> out = new LinkedHashMap<>();
        for (OrderItemVertical v : new OrderItemVertical[]{OrderItemVertical.FLIGHT, OrderItemVertical.CAR, OrderItemVertical.BUS}) {
            out.put(v.name(), new VerticalPolicy(resolver.policyOf(v), resolver.freeHoursOf(v)));
        }
        out.put("FLIGHT_DUFFEL", new VerticalPolicy("AIRLINE_RULES", null, AIRLINE_RULES_NOTE));
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic())
                .body(ApiResponse.of(out));
    }
}
