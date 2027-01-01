package com.waylo.hotelservice.documents;

import com.waylo.hotelservice.documents.HotelDocumentDtos.CertificateNumber;
import com.waylo.hotelservice.documents.HotelDocumentDtos.RejectRequest;
import com.waylo.hotelservice.documents.HotelDocumentDtos.StoredFile;
import com.waylo.hotelservice.exception.AccessDeniedException;
import com.waylo.hotelservice.exception.AuthenticationRequiredException;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.security.HotelAccessGuard;
import com.waylo.hotelservice.service.HotelService;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockMultipartFile;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class HotelDocumentControllerTest {

    HotelDocumentService service = mock(HotelDocumentService.class);
    HotelAccessGuard guard = mock(HotelAccessGuard.class);
    HotelService hotelService = mock(HotelService.class);
    HotelDocumentController controller = new HotelDocumentController(service, guard, hotelService);
    UUID org = UUID.randomUUID();
    UUID user = UUID.randomUUID();
    UUID id = UUID.randomUUID();

    @Test
    void partnerEndpointsRunTheOrganizationGuardFirst() {
        doThrow(new AccessDeniedException("no")).when(guard).requireCreate(user, org);

        assertThatThrownBy(() -> controller.list(user, org)).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> controller.status(user, org)).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> controller.partnerFile(user, org, id)).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> controller.upload(user, org, new MockMultipartFile("file", new byte[] {1}), "TAX_CERTIFICATE", "1", null, null))
                .isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(service);
    }

    @Test
    void anonymousPartnerCall_401() {
        doThrow(new AuthenticationRequiredException("login")).when(guard).requireCreate(null, org);
        assertThatThrownBy(() -> controller.list(null, org)).isInstanceOf(AuthenticationRequiredException.class);
    }

    @Test
    void upload_returns201() {
        MockMultipartFile file = new MockMultipartFile("file", new byte[] {0x25});
        ResponseEntity<?> r = controller.upload(user, org, file, "TAX_CERTIFICATE", "1", null, null);
        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        verify(guard).requireCreate(user, org);
    }

    @Test
    void file_isServedPrivateWithTheStoredContentType() {
        when(service.partnerFile(org, id)).thenReturn(new StoredFile(new byte[] {1}, "application/pdf", "f.pdf"));
        ResponseEntity<byte[]> r = controller.partnerFile(user, org, id);
        assertThat(r.getHeaders().getContentType().toString()).isEqualTo("application/pdf");
        assertThat(r.getHeaders().getCacheControl()).contains("no-store");
        assertThat(r.getHeaders().getFirst("X-Content-Type-Options")).isEqualTo("nosniff");
    }

    @Test
    void publicNumber_publicHotelReturnsOnlyTheNumber() {
        when(hotelService.isPublic(id)).thenReturn(true);
        when(service.publicNumber(id)).thenReturn(new CertificateNumber("2026-777"));
        ResponseEntity<CertificateNumber> r = controller.publicNumber(id);
        assertThat(r.getBody().number()).isEqualTo("2026-777");
    }

    @Test
    void publicNumber_nonPublicOrUnknownHotel_404_andNoDocumentLookup() {
        when(hotelService.isPublic(id)).thenReturn(false);
        assertThatThrownBy(() -> controller.publicNumber(id)).isInstanceOf(ResourceNotFoundException.class);
        UUID unknown = UUID.randomUUID();
        when(hotelService.isPublic(unknown)).thenThrow(new ResourceNotFoundException("Hotel", "id", unknown));
        assertThatThrownBy(() -> controller.publicNumber(unknown)).isInstanceOf(ResourceNotFoundException.class);
        verify(service, never()).publicNumber(any());
    }

    @Test
    void adminEndpointsRequireTheAdminRole() {
        for (String role : new String[] {null, "USER", "PARTNER"}) {
            assertThatThrownBy(() -> controller.adminList(role, "PENDING", null, 50)).isInstanceOf(AccessDeniedException.class);
            assertThatThrownBy(() -> controller.adminFile(role, id)).isInstanceOf(AccessDeniedException.class);
            assertThatThrownBy(() -> controller.approve(user, role, id)).isInstanceOf(AccessDeniedException.class);
            assertThatThrownBy(() -> controller.reject(user, role, id, new RejectRequest("x"))).isInstanceOf(AccessDeniedException.class);
        }
        verifyNoInteractions(service);
    }

    @Test
    void adminApproveAndReject_passTheAdminIdAndReason() {
        controller.approve(user, "ADMIN", id);
        verify(service).approve(user, id);
        controller.reject(user, "ADMIN", id, new RejectRequest("Okunmuyor"));
        verify(service).reject(user, id, "Okunmuyor");
        controller.reject(user, "ADMIN", id, null);
        verify(service).reject(user, id, null);
        assertThatThrownBy(() -> controller.approve(null, "ADMIN", id)).isInstanceOf(AuthenticationRequiredException.class);
    }
}
