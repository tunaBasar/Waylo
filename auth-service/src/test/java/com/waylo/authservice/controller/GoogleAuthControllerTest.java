package com.waylo.authservice.controller;

import com.waylo.authservice.dto.ApiResponse;
import com.waylo.authservice.dto.AuthResponse;
import com.waylo.authservice.dto.GoogleLoginRequest;
import com.waylo.authservice.service.AuthService;
import com.waylo.authservice.service.google.GoogleAuthService;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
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
        verify(service, never()).signIn(anyString(), anyBoolean());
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
