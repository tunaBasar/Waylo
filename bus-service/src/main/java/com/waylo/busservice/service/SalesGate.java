package com.waylo.busservice.service;

import com.waylo.busservice.config.BusSettings;
import com.waylo.busservice.domain.AgentProfile;
import com.waylo.busservice.repository.AgentProfileRepository;
import org.springframework.stereotype.Component;

/**
 * Bus sales are open only when the legal switch BUS_SALES_ENABLED is on and Waylo's agent identity is complete
 * (BUS-COMPLIANCE-CONTRACT.md sections 1 and 8): a ticket without the agent data must not be sold.
 */
@Component
public class SalesGate {

    private final BusSettings settings;
    private final AgentProfileRepository profiles;

    public SalesGate(BusSettings settings, AgentProfileRepository profiles) {
        this.settings = settings;
        this.profiles = profiles;
    }

    public boolean open() {
        return settings.salesEnabled() && agentComplete();
    }

    public boolean agentComplete() {
        return profiles.findById(AgentProfile.SINGLETON_ID).map(AgentProfile::complete).orElse(false);
    }

    /** The agent identity for the checkout line and the ticket (sections 6.1 and 6.2); empty before an admin saved it. */
    public java.util.Optional<AgentProfile> agent() {
        return profiles.findById(AgentProfile.SINGLETON_ID);
    }
}
