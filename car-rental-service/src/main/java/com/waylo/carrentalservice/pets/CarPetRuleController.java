package com.waylo.carrentalservice.pets;

import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.dto.ApiResponse;
import com.waylo.carrentalservice.exception.BusinessRuleException;
import jakarta.persistence.EntityManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * D143: the rental company's pet rule. Public read before buying ({petRule: null} when the company said nothing,
 * the client then shows nothing), partner write with the fleet right.
 */
@RestController
public class CarPetRuleController {

    public record PetRule(UUID organizationId, String petRule) {}
    public record PetRuleUpdate(String petRule) {}

    static final int MAX = 300;
    private static final Pattern BAD = Pattern.compile("[<>]|https?://|www\\.", Pattern.CASE_INSENSITIVE);

    private final EntityManager em;
    private final AuthGateway auth;

    public CarPetRuleController(EntityManager em, AuthGateway auth) {
        this.em = em;
        this.auth = auth;
    }

    @GetMapping("/api/car-offers/pet-rule")
    @Transactional(readOnly = true)
    public ApiResponse<PetRule> get(@RequestParam UUID organizationId) {
        return ApiResponse.of(new PetRule(organizationId, read(organizationId)));
    }

    @GetMapping("/api/partner/organizations/{orgId}/car-pet-rule")
    @Transactional(readOnly = true)
    public ApiResponse<PetRule> partnerGet(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId) {
        auth.requireFleetManager(user, orgId);
        return ApiResponse.of(new PetRule(orgId, read(orgId)));
    }

    @PutMapping("/api/partner/organizations/{orgId}/car-pet-rule")
    @Transactional
    public ApiResponse<PetRule> put(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId, @RequestBody PetRuleUpdate body) {
        auth.requireFleetManager(user, orgId);
        String text = clean(body == null ? null : body.petRule());
        em.createNativeQuery("INSERT INTO car_company_rules (organization_id, pet_rule, updated_at) VALUES (:org, :rule, now()) "
                        + "ON CONFLICT (organization_id) DO UPDATE SET pet_rule = EXCLUDED.pet_rule, updated_at = now()")
                .setParameter("org", orgId).setParameter("rule", text).executeUpdate();
        return ApiResponse.of(new PetRule(orgId, text));
    }

    static String clean(String raw) {
        if (raw == null) return null;
        String t = raw.strip().replaceAll("\\s+", " ");
        if (t.isEmpty()) return null;
        if (t.length() > MAX || BAD.matcher(t).find()) {
            throw new BusinessRuleException("INVALID_PET_RULE", "Pet rule: at most " + MAX + " characters, no links");
        }
        return t;
    }

    private String read(UUID orgId) {
        List<?> rows = em.createNativeQuery("SELECT pet_rule FROM car_company_rules WHERE organization_id = :org")
                .setParameter("org", orgId).getResultList();
        return rows.isEmpty() ? null : (String) rows.get(0);
    }
}
