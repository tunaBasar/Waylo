package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.client.OrgInfo;
import com.waylo.busservice.domain.Bus;
import com.waylo.busservice.domain.BusDocument;
import com.waylo.busservice.domain.DocumentStatus;
import com.waylo.busservice.domain.DocumentType;
import com.waylo.busservice.event.OutboxWriter;
import com.waylo.busservice.repository.BusDocumentRepository;
import com.waylo.busservice.repository.BusRepository;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;

import java.time.Clock;
import java.time.Instant;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** hog 01.01.2027: the admin bus document list asks auth once and the buses once, however many companies and rows. */
class BusDocumentAdminListTest {

    private final AuthGateway auth = mock(AuthGateway.class);
    private final BusDocumentRepository documents = mock(BusDocumentRepository.class);
    private final BusRepository buses = mock(BusRepository.class);
    private final DocumentService service = new DocumentService(auth, documents, buses, Clock.systemUTC(),
            System.getProperty("java.io.tmpdir"), mock(OutboxWriter.class));

    private static BusDocument doc(UUID org, UUID bus, int minutes) {
        BusDocument d = new BusDocument();
        d.id = UUID.randomUUID();
        d.organizationId = org;
        d.busId = bus;
        d.type = DocumentType.VEHICLE_REGISTRATION;
        d.status = DocumentStatus.PENDING;
        d.documentNumber = "N" + minutes;
        d.createdAt = Instant.parse("2027-01-01T00:00:00Z").plusSeconds(minutes * 60L);
        return d;
    }

    @Test
    void oneAuthCallAndOneBusQueryForFiftyCompanies_andAPageWithItsTotal() {
        List<BusDocument> rows = new ArrayList<>();
        Map<UUID, OrgInfo> orgs = new HashMap<>();
        List<Bus> fleet = new ArrayList<>();
        for (int i = 0; i < 50; i++) {
            UUID org = UUID.randomUUID();
            Bus b = new Bus();
            b.id = UUID.randomUUID();
            b.plateNumber = "06AB" + i;
            b.brand = "Mercedes";
            b.model = "Travego";
            fleet.add(b);
            rows.add(doc(org, b.id, i));
            orgs.put(org, new OrgInfo(org, "Firma " + i, "ACTIVE", "BUS", "COMPANY"));
        }
        when(documents.findAllByOrderByCreatedAtDesc()).thenReturn(rows);
        when(auth.lookup(any())).thenReturn(new com.waylo.busservice.client.OrgLookup<>(orgs, java.util.Set.of()));
        when(buses.findAllById(any())).thenReturn(fleet);

        var list = service.adminList(null);

        assertThat(list).hasSize(50).allSatisfy(r -> {
            assertThat(r.organizationName()).startsWith("Firma ");
            assertThat(r.busLabel()).startsWith("06AB");
        });
        verify(auth, times(1)).lookup(any());
        verify(auth, never()).organization(any());
        verify(buses, times(1)).findAllById(any());
        verify(buses, never()).findById(any());

        when(documents.adminPage(any())).thenReturn(new PageImpl<>(rows.subList(0, 10), PageRequest.of(0, 10), 50));
        var page = service.adminPage(null, 0, 10);
        assertThat(page.items()).hasSize(10);
        assertThat(page.total()).isEqualTo(50);
    }
}
