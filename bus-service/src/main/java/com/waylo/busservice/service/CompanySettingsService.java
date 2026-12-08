package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.domain.OrganizationSettings;
import com.waylo.busservice.dto.BusDtos.CompanySettings;
import com.waylo.busservice.repository.OrganizationSettingsRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/** Partner bus settings (BUS-COMPLIANCE-CONTRACT.md section 4): BUS_MANAGE on the org, RLS keeps it to own rows. */
@Service
public class CompanySettingsService {

    private final AuthGateway auth;
    private final OrganizationSettingsRepository settings;

    public CompanySettingsService(AuthGateway auth, OrganizationSettingsRepository settings) {
        this.auth = auth;
        this.settings = settings;
    }

    @Transactional(readOnly = true)
    public CompanySettings get(UUID userId, UUID orgId) {
        auth.requireBusManager(userId, orgId);
        return new CompanySettings(settings.allowsMixedNeighbours(orgId));
    }

    @Transactional
    public CompanySettings update(UUID userId, UUID orgId, CompanySettings req) {
        auth.requireBusManager(userId, orgId);
        OrganizationSettings s = settings.findById(orgId).orElseGet(() -> {
            OrganizationSettings fresh = new OrganizationSettings();
            fresh.organizationId = orgId;
            return fresh;
        });
        s.allowMixedGenderNeighbours = req.allowMixedGenderNeighbours();
        settings.save(s);
        return new CompanySettings(s.allowMixedGenderNeighbours);
    }
}
