package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.client.OrgInfo;
import com.waylo.busservice.domain.AuthorizationType;
import com.waylo.busservice.domain.BusDocument;
import com.waylo.busservice.domain.DocumentType;
import com.waylo.busservice.dto.BusDtos.DocumentResponse;
import com.waylo.busservice.exception.BusinessRuleException;
import com.waylo.busservice.repository.BusDocumentRepository;
import com.waylo.busservice.repository.BusRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.file.Path;
import java.time.Clock;
import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** BUS-COMPLIANCE-CONTRACT.md section 2: authorization type and number, agency contract upload. */
class DocumentServiceAuthorizationTest {

    private static final byte[] PDF = "%PDF-1.4\n%demo\n".getBytes();
    private static final byte[] PNG = {(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0};

    @TempDir Path dir;
    private final AuthGateway auth = mock(AuthGateway.class);
    private final BusDocumentRepository documents = mock(BusDocumentRepository.class);
    private final UUID user = UUID.randomUUID();
    private final UUID org = UUID.randomUUID();
    private DocumentService service;

    @BeforeEach
    void setUp() {
        service = new DocumentService(auth, documents, mock(BusRepository.class), Clock.systemUTC(), dir.toString(),
                mock(com.waylo.busservice.event.OutboxWriter.class));
        when(auth.requireBusManager(user, org)).thenReturn(new OrgInfo(org, "Acme", "ACTIVE", "BUS", "COMPANY"));
        when(documents.save(any(BusDocument.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    private DocumentResponse upload(DocumentType type, byte[] content, AuthorizationType authType, String authNumber) {
        return service.upload(user, org, new MockMultipartFile("file", "belge.pdf", null, content), type,
                type == DocumentType.TAX_CERTIFICATE ? "1234567890" : "D1-123",
                type.isValidUntilRequired() ? LocalDate.of(2030, 1, 1) : null, null, authType, authNumber);
    }

    @Test
    void d1AndB1AreAcceptedAndNumberDefaultsToDocumentNumber() {
        DocumentResponse d1 = upload(DocumentType.TRANSPORT_AUTHORIZATION, PDF, AuthorizationType.D1, null);
        assertThat(d1.authorizationType()).isEqualTo(AuthorizationType.D1);
        assertThat(d1.authorizationNumber()).isEqualTo("D1-123");
        DocumentResponse b1 = upload(DocumentType.TRANSPORT_AUTHORIZATION, PDF, AuthorizationType.B1, " B1-9 ");
        assertThat(b1.authorizationNumber()).isEqualTo("B1-9");
    }

    @Test
    void unscheduledAuthorizationsAreRejectedWithTurkishText() {
        for (AuthorizationType t : new AuthorizationType[]{AuthorizationType.D2, AuthorizationType.B2}) {
            assertThatThrownBy(() -> upload(DocumentType.TRANSPORT_AUTHORIZATION, PDF, t, null))
                    .isInstanceOf(BusinessRuleException.class)
                    .hasMessage("Tarifesiz taşımacılık belgesiyle bilet satılamaz.")
                    .extracting(e -> ((BusinessRuleException) e).getRuleCode()).isEqualTo("UNSCHEDULED_AUTHORIZATION");
        }
        verify(documents, never()).save(any());
    }

    @Test
    void authorizationTypeIsRequiredForTransportAuthorizationOnly() {
        assertThatThrownBy(() -> upload(DocumentType.TRANSPORT_AUTHORIZATION, PDF, null, null))
                .isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> upload(DocumentType.TAX_CERTIFICATE, PDF, AuthorizationType.D1, null))
                .isInstanceOf(BusinessRuleException.class);
        assertThat(upload(DocumentType.TAX_CERTIFICATE, PDF, null, null).authorizationType()).isNull();
    }

    @Test
    void agencyContractMustBeAPdf() {
        assertThat(upload(DocumentType.AGENCY_CONTRACT, PDF, null, null).type()).isEqualTo(DocumentType.AGENCY_CONTRACT);
        assertThatThrownBy(() -> upload(DocumentType.AGENCY_CONTRACT, PNG, null, null))
                .isInstanceOf(BusinessRuleException.class);
    }
}
