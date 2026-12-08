package com.waylo.busservice.service;

import com.waylo.busservice.domain.AgentProfile;
import com.waylo.busservice.dto.BusDtos.AgentProfileRequest;
import com.waylo.busservice.dto.BusDtos.AgentProfileResponse;
import com.waylo.busservice.repository.AgentProfileRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/** Admin "Acente bilgileri" (BUS-COMPLIANCE-CONTRACT.md section 1): one record, ADMIN only, every change logged. */
@Service
public class AgentProfileService {

    private static final Logger log = LoggerFactory.getLogger(AgentProfileService.class);

    private final AgentProfileRepository profiles;

    public AgentProfileService(AgentProfileRepository profiles) {
        this.profiles = profiles;
    }

    @Transactional(readOnly = true)
    public AgentProfileResponse get() {
        return AgentProfileResponse.of(profiles.findById(AgentProfile.SINGLETON_ID).orElse(null));
    }

    @Transactional
    public AgentProfileResponse update(UUID adminId, AgentProfileRequest req) {
        AgentProfile p = profiles.findById(AgentProfile.SINGLETON_ID).orElseGet(() -> {
            AgentProfile fresh = new AgentProfile();
            fresh.id = AgentProfile.SINGLETON_ID;
            return fresh;
        });
        p.tradeName = req.tradeName().trim();
        p.address = req.address().trim();
        p.authorizationNumber = req.authorizationNumber().trim();
        p.taxOffice = req.taxOffice().trim();
        p.taxNumber = req.taxNumber().trim();
        p.mersisNumber = req.mersisNumber().trim();
        p.phone = req.phone().trim();
        p.email = req.email().trim();
        p.updatedBy = adminId;
        AgentProfile saved = profiles.save(p);
        log.info("agent profile updated by admin {}: tradeName={}, authorizationNumber={}", adminId,
                saved.tradeName, saved.authorizationNumber);
        return AgentProfileResponse.of(saved);
    }
}
