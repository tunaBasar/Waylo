package com.waylo.busservice.service;

import com.waylo.busservice.config.BusSettings;
import com.waylo.busservice.domain.AgentProfile;
import com.waylo.busservice.repository.AgentProfileRepository;
import org.junit.jupiter.api.Test;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

/** BUS-COMPLIANCE-CONTRACT.md section 1: missing agent identity closes bus sales even with the switch on. */
class SalesGateTest {

    private final AgentProfileRepository repo = mock(AgentProfileRepository.class);

    static AgentProfile complete() {
        AgentProfile p = new AgentProfile();
        p.id = AgentProfile.SINGLETON_ID;
        p.tradeName = "Waylo Seyahat Acentası (DEMO)";
        p.address = "Demo Mah. 1, Ankara";
        p.authorizationNumber = "F1-DEMO-0001";
        p.taxOffice = "Demo VD";
        p.taxNumber = "1234567890";
        p.mersisNumber = "0123456789012345";
        p.phone = "+90 312 000 00 00";
        p.email = "acente@waylo.demo";
        return p;
    }

    @Test
    void openWhenSwitchOnAndProfileComplete() {
        when(repo.findById(AgentProfile.SINGLETON_ID)).thenReturn(Optional.of(complete()));
        assertThat(new SalesGate(new BusSettings(true, 15, 30), repo).open()).isTrue();
    }

    @Test
    void closedWhenSwitchOff() {
        when(repo.findById(AgentProfile.SINGLETON_ID)).thenReturn(Optional.of(complete()));
        assertThat(new SalesGate(new BusSettings(false, 15, 30), repo).open()).isFalse();
    }

    @Test
    void closedWithoutProfile() {
        when(repo.findById(AgentProfile.SINGLETON_ID)).thenReturn(Optional.empty());
        SalesGate gate = new SalesGate(new BusSettings(true, 15, 30), repo);
        assertThat(gate.open()).isFalse();
        assertThat(gate.agentComplete()).isFalse();
    }

    @Test
    void closedWhenOneFieldIsBlank() {
        AgentProfile p = complete();
        p.mersisNumber = "  ";
        when(repo.findById(AgentProfile.SINGLETON_ID)).thenReturn(Optional.of(p));
        assertThat(new SalesGate(new BusSettings(true, 15, 30), repo).open()).isFalse();
    }
}
