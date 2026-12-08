package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.client.OrgInfo;
import com.waylo.busservice.config.BusSettings;
import com.waylo.busservice.domain.*;
import com.waylo.busservice.dto.BusDtos.SaleInfo;
import com.waylo.busservice.repository.*;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

/** BUS-COMPLIANCE-CONTRACT.md section 6.1: carrier and seller data shown before payment. */
class OfferServiceSaleInfoTest {

    private final AuthGateway auth = mock(AuthGateway.class);
    private final BusDocumentRepository documents = mock(BusDocumentRepository.class);
    private final SalesGate gate = mock(SalesGate.class);
    private final OrganizationSettingsRepository orgSettings = mock(OrganizationSettingsRepository.class);
    private final OfferService service = new OfferService(auth, new BusSettings(true, 15, 30), Clock.systemUTC(),
            mock(TripRepository.class), mock(TripStopRepository.class), mock(TripFareRepository.class),
            mock(BusRepository.class), mock(TerminalRepository.class), documents, mock(TicketRepository.class), gate,
            orgSettings);
    private final UUID orgId = UUID.randomUUID();

    @Test
    void carrierAuthorizationOfTheNewestApprovedDocumentAndAgentLine() {
        when(auth.lookupOrEmpty(orgId)).thenReturn(Optional.of(new OrgInfo(orgId, "Acme Turizm", "ACTIVE", "BUS", "COMPANY")));
        when(documents.findByOrganizationIdAndBusIdIsNull(orgId)).thenReturn(List.of(
                auth("D1-OLD", DocumentStatus.APPROVED, "2026-01-01T00:00:00Z"),
                auth("D1-NEW", DocumentStatus.APPROVED, "2026-06-01T00:00:00Z"),
                auth("D1-PENDING", DocumentStatus.PENDING, "2026-07-01T00:00:00Z")));
        AgentProfile p = new AgentProfile();
        p.tradeName = "Waylo Seyahat Acentası (DEMO)";
        p.mersisNumber = "0000000000000000";
        p.authorizationNumber = "F1-DEMO-0001";
        p.address = "DEMO adres";
        when(gate.agent()).thenReturn(Optional.of(p));

        SaleInfo info = service.saleInfo(trip());

        assertThat(info.carrierName()).isEqualTo("Acme Turizm");
        assertThat(info.carrierAuthorizationType()).isEqualTo("D1");
        assertThat(info.carrierAuthorizationNumber()).isEqualTo("D1-NEW");
        assertThat(info.agentTradeName()).isEqualTo("Waylo Seyahat Acentası (DEMO)");
        assertThat(info.agentMersisNumber()).isEqualTo("0000000000000000");
        assertThat(info.agentAuthorizationNumber()).isEqualTo("F1-DEMO-0001");
        assertThat(info.agentAddress()).isEqualTo("DEMO adres");
    }

    @Test
    void missingDataGivesNullFieldsNotAnError() {
        when(auth.lookupOrEmpty(orgId)).thenReturn(Optional.empty());
        when(documents.findByOrganizationIdAndBusIdIsNull(orgId)).thenReturn(List.of());
        when(gate.agent()).thenReturn(Optional.empty());

        SaleInfo info = service.saleInfo(trip());

        assertThat(info).isEqualTo(new SaleInfo(null, null, null, null, null, null, null, null));
    }

    @Test
    void carrierAddressComesFromTheCompanysBusSettings() {
        // BUS-COMPLIANCE-CONTRACT.md 10.2 (d): the e-ticket shows where the carrier sits
        when(auth.lookupOrEmpty(orgId)).thenReturn(Optional.of(new OrgInfo(orgId, "Acme Turizm", "ACTIVE", "BUS", "COMPANY")));
        when(documents.findByOrganizationIdAndBusIdIsNull(orgId)).thenReturn(List.of());
        when(gate.agent()).thenReturn(Optional.empty());
        when(orgSettings.addressOf(orgId)).thenReturn("Esenler Otogarı No: 12, Bayrampaşa, İstanbul");

        SaleInfo info = service.saleInfo(trip());

        assertThat(info.carrierName()).isEqualTo("Acme Turizm");
        assertThat(info.carrierAddress()).isEqualTo("Esenler Otogarı No: 12, Bayrampaşa, İstanbul");
        assertThat(info.agentAddress()).isNull();  // the agent's address stays the agent's own
    }

    private Trip trip() {
        Trip t = new Trip();
        t.id = UUID.randomUUID();
        t.organizationId = orgId;
        return t;
    }

    private BusDocument auth(String number, DocumentStatus status, String createdAt) {
        BusDocument d = new BusDocument();
        d.id = UUID.randomUUID();
        d.organizationId = orgId;
        d.type = DocumentType.TRANSPORT_AUTHORIZATION;
        d.status = status;
        d.authorizationType = AuthorizationType.D1;
        d.authorizationNumber = number;
        d.createdAt = Instant.parse(createdAt);
        return d;
    }
}
