package com.waylo.authservice.controller;

import com.waylo.authservice.dto.ApiResponse;
import com.waylo.authservice.dto.AuthResponse;
import com.waylo.authservice.dto.GoogleLoginRequest;
import com.waylo.authservice.service.AuthService;
import com.waylo.authservice.service.google.GoogleAuthService;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Feature off (no client id) answers 404 on every route; otherwise 200, 401 and 429 like the password login. */
class GoogleAuthControllerTest {

    private final GoogleAuthService service = mock(GoogleAuthService.class);
    private final GoogleAuthController controller = new GoogleAuthController(service);

    @Test
    void featureOff_answers404_andNeverTouchesTheService() {
        when(service.enabled()).thenReturn(false);
        assertThat(controller.signIn(new GoogleLoginRequest("tok", false)).getStatusCode().value()).isEqualTo(404);
        assertThat(controller.status(UUID.randomUUID()).getStatusCode().value()).isEqualTo(404);
        assertThat(controller.unlink(UUID.randomUUID()).getStatusCode().value()).isEqualTo(404);
        assertThat(controller.link(UUID.randomUUID(), new GoogleLoginRequest("tok", false)).getStatusCode().value()).isEqualTo(404);
        verify(service, never()).signIn(anyString(), anyBoolean());
        verify(service, never()).link(any(), anyString());
    }

    @Test
    void trustRuleCodes_mapToStatusCodes() {
        when(service.enabled()).thenReturn(true);
        when(service.signIn("role", false)).thenReturn(ApiResponse.error(GoogleAuthService.NOT_FOR_ROLE_MESSAGE, GoogleAuthService.NOT_FOR_ROLE_CODE));
        when(service.signIn("needs", false)).thenReturn(ApiResponse.error(GoogleAuthService.LINK_NEEDS_PASSWORD_MESSAGE, GoogleAuthService.LINK_NEEDS_PASSWORD_CODE));
        when(service.signIn("untrusted", false)).thenReturn(ApiResponse.error(GoogleAuthService.EMAIL_NOT_TRUSTED_MESSAGE, GoogleAuthService.EMAIL_NOT_TRUSTED_CODE));
        assertThat(controller.signIn(new GoogleLoginRequest("role", false)).getStatusCode().value()).isEqualTo(403);
        assertThat(controller.signIn(new GoogleLoginRequest("needs", false)).getStatusCode().value()).isEqualTo(409);
        assertThat(controller.signIn(new GoogleLoginRequest("untrusted", false)).getStatusCode().value()).isEqualTo(422);
    }

    @Test
    void signedInLink_mapsToStatusCodes() {
        UUID id = UUID.randomUUID();
        when(service.enabled()).thenReturn(true);
        when(service.link(id, "ok")).thenReturn(ApiResponse.success("Google hesabı bağlandı"));
        when(service.link(id, "taken")).thenReturn(ApiResponse.error(GoogleAuthService.ALREADY_LINKED_MESSAGE, GoogleAuthService.ALREADY_LINKED_CODE));
        when(service.link(id, "bad")).thenReturn(ApiResponse.error(GoogleAuthService.FAILED_MESSAGE));
        when(service.link(id, "role")).thenReturn(ApiResponse.error(GoogleAuthService.NOT_FOR_ROLE_MESSAGE, GoogleAuthService.NOT_FOR_ROLE_CODE));
        assertThat(controller.link(id, new GoogleLoginRequest("ok", false)).getStatusCode().value()).isEqualTo(200);
        assertThat(controller.link(id, new GoogleLoginRequest("taken", false)).getStatusCode().value()).isEqualTo(409);
        assertThat(controller.link(id, new GoogleLoginRequest("bad", false)).getStatusCode().value()).isEqualTo(401);
        assertThat(controller.link(id, new GoogleLoginRequest("role", false)).getStatusCode().value()).isEqualTo(403);
    }

    @Test
    void successRefusalAndLock_mapToStatusCodes() {
        when(service.enabled()).thenReturn(true);
        AuthResponse body = new AuthResponse("a", "r", UUID.randomUUID(), "e@x.com", "E", "K", "USER", true);
        when(service.signIn("ok", true)).thenReturn(ApiResponse.success("Giriş başarılı", body));
        when(service.signIn("bad", false)).thenReturn(ApiResponse.error(GoogleAuthService.FAILED_MESSAGE));
        when(service.signIn("locked", false)).thenReturn(ApiResponse.error(AuthService.LOCKED_MESSAGE));
        assertThat(controller.signIn(new GoogleLoginRequest("ok", true)).getStatusCode().value()).isEqualTo(200);
        assertThat(controller.signIn(new GoogleLoginRequest("bad", false)).getStatusCode().value()).isEqualTo(401);
        assertThat(controller.signIn(new GoogleLoginRequest("locked", false)).getStatusCode().value()).isEqualTo(429);
    }

    @Test
    void unlinkWithoutPassword_is409() {
        UUID id = UUID.randomUUID();
        when(service.enabled()).thenReturn(true);
        when(service.unlink(id)).thenReturn(ApiResponse.error(GoogleAuthService.PASSWORD_REQUIRED_MESSAGE, GoogleAuthService.PASSWORD_REQUIRED_CODE));
        assertThat(controller.unlink(id).getStatusCode().value()).isEqualTo(409);
    }
}
