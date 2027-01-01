package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.domain.OrganizationSettings;
import com.waylo.busservice.dto.BusDtos.CompanySettings;
import com.waylo.busservice.exception.BusinessRuleException;
import com.waylo.busservice.repository.OrganizationSettingsRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/** Partner bus settings (BUS-COMPLIANCE-CONTRACT.md section 4): BUS_MANAGE on the org, RLS keeps it to own rows. */
@Service
public class CompanySettingsService {

    static final int MAX_ADDRESS = 500;

    private final AuthGateway auth;
    private final OrganizationSettingsRepository settings;

    public CompanySettingsService(AuthGateway auth, OrganizationSettingsRepository settings) {
        this.auth = auth;
        this.settings = settings;
    }

    @Transactional(readOnly = true)
    public CompanySettings get(UUID userId, UUID orgId) {
        auth.requireBusManager(userId, orgId);
        return new CompanySettings(settings.allowsMixedNeighbours(orgId), settings.addressOf(orgId), petRuleOf(orgId));
    }

    /** D143: public, shown before buying; null when the company said nothing. */
    @Transactional(readOnly = true)
    public String petRuleOf(UUID orgId) {
        return settings.findById(orgId).map(s -> s.petRule).orElse(null);
    }

    @Transactional
    public CompanySettings update(UUID userId, UUID orgId, CompanySettings req) {
        auth.requireBusManager(userId, orgId);
        String address = req.address() == null ? null : req.address().trim();
        if (address != null && address.length() > MAX_ADDRESS) {
            throw new BusinessRuleException("ADDRESS_TOO_LONG", "Address must be at most " + MAX_ADDRESS + " characters");
        }
        OrganizationSettings s = settings.findById(orgId).orElseGet(() -> {
            OrganizationSettings fresh = new OrganizationSettings();
            fresh.organizationId = orgId;
            return fresh;
        });
        s.allowMixedGenderNeighbours = req.allowMixedGenderNeighbours();
        if (address != null) s.address = address.isEmpty() ? null : address;  // null in the request = unchanged
        if (req.petRule() != null) s.petRule = PetRules.clean(req.petRule());  // null = unchanged, "" = clear
        settings.save(s);
        return new CompanySettings(s.allowMixedGenderNeighbours, s.address, s.petRule);
    }
}
