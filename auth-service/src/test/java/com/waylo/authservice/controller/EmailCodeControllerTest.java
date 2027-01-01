package com.waylo.authservice.controller;

import com.waylo.authservice.dto.ApiResponse;
import com.waylo.authservice.dto.AuthResponse;
import com.waylo.authservice.dto.ForgotPasswordRequest;
import com.waylo.authservice.dto.ResetPasswordRequest;
import com.waylo.authservice.dto.VerifyEmailRequest;
import com.waylo.authservice.service.AccountService;
import com.waylo.authservice.service.AuthService;
import com.waylo.authservice.service.CodeResendTooSoonException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** D72 code endpoints and D73 rememberMe on login. */
class EmailCodeControllerTest {

    private MockMvc auth;
    private MockMvc me;
    private AuthService authService;
    private AccountService accountService;

    @BeforeEach
    void setUp() {
        authService = mock(AuthService.class);
        accountService = mock(AccountService.class);
        auth = MockMvcBuilders.standaloneSetup(new AuthController(authService)).setControllerAdvice(new AuthErrorAdvice()).build();
        me = MockMvcBuilders.standaloneSetup(new MeController(accountService, org.mockito.Mockito.mock(com.waylo.authservice.service.AccountClosingGuard.class))).setControllerAdvice(new AuthErrorAdvice()).build();
    }

    @Test
    void login_passesRememberMe() throws Exception {
        when(authService.login(any(), any())).thenReturn(ApiResponse.success("ok", null));

        auth.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"a@b.com\",\"password\":\"pw\",\"rememberMe\":true}"))
                .andExpect(status().isOk());
        auth.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"a@b.com\",\"password\":\"pw\"}"))
                .andExpect(status().isOk());

        var cap = ArgumentCaptor.forClass(com.waylo.authservice.dto.LoginRequest.class);
        verify(authService, times(2)).login(cap.capture(), any());
        assertThat(cap.getAllValues().get(0).rememberMeOrDefault()).isTrue();
        assertThat(cap.getAllValues().get(1).rememberMeOrDefault()).isFalse();
    }

    @Test
    void verifyEmail_rightCode_returnsLoginBody() throws Exception {
        AuthResponse body = new AuthResponse("at", "rt", UUID.randomUUID(), "a@b.com", "A", "B", "USER", true);
        when(authService.verifyEmailCode(any())).thenReturn(ApiResponse.success("E-posta başarıyla doğrulandı!", body));

        auth.perform(post("/api/auth/verify-email").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"a@b.com\",\"code\":\"123456\",\"rememberMe\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.token").value("at"))
                .andExpect(jsonPath("$.data.refreshToken").value("rt"));

        var cap = ArgumentCaptor.forClass(VerifyEmailRequest.class);
        verify(authService).verifyEmailCode(cap.capture());
        assertThat(cap.getValue().code()).isEqualTo("123456");
        assertThat(cap.getValue().rememberMeOrDefault()).isTrue();
    }

    @Test
    void verifyEmail_wrongCode_400WithTurkishMessage() throws Exception {
        when(authService.verifyEmailCode(any()))
                .thenReturn(ApiResponse.error("Kod hatalı. 4 deneme hakkınız kaldı.", AuthService.CODE_INVALID));

        auth.perform(post("/api/auth/verify-email").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"a@b.com\",\"code\":\"000000\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Kod hatalı. 4 deneme hakkınız kaldı."))
                .andExpect(jsonPath("$.code").value("CODE_INVALID"));
    }

    @Test
    void resendVerification_jsonBody_200() throws Exception {
        when(authService.resendVerification("a@b.com")).thenReturn(ApiResponse.success("ok"));

        auth.perform(post("/api/auth/resend-verification").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"a@b.com\"}"))
                .andExpect(status().isOk());
        verify(authService).resendVerification("a@b.com");
    }

    @Test
    void resendVerification_tooSoon_429WithSecondsLeft() throws Exception {
        when(authService.resendVerification("a@b.com")).thenThrow(new CodeResendTooSoonException(37));

        auth.perform(post("/api/auth/resend-verification").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"a@b.com\"}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "37"))
                .andExpect(jsonPath("$.code").value("CODE_RESEND_TOO_SOON"))
                .andExpect(jsonPath("$.data.retryAfterSeconds").value(37));
    }

    @Test
    void forgotPassword_tooSoon_429() throws Exception {
        when(authService.forgotPassword(any(ForgotPasswordRequest.class))).thenThrow(new CodeResendTooSoonException(10));

        auth.perform(post("/api/auth/forgot-password").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"a@b.com\"}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("CODE_RESEND_TOO_SOON"));
    }

    @Test
    void resetPassword_takesEmailCodeAndNewPassword() throws Exception {
        when(authService.resetPassword(any())).thenReturn(ApiResponse.success("Şifreniz başarıyla güncellendi"));

        auth.perform(post("/api/auth/reset-password").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"a@b.com\",\"code\":\"123456\",\"newPassword\":\"Yeni-Sifre-2026!\"}"))
                .andExpect(status().isOk());

        var cap = ArgumentCaptor.forClass(ResetPasswordRequest.class);
        verify(authService).resetPassword(cap.capture());
        assertThat(cap.getValue().email()).isEqualTo("a@b.com");
        assertThat(cap.getValue().code()).isEqualTo("123456");
    }

    @Test
    void resetPassword_withoutCode_400() throws Exception {
        auth.perform(post("/api/auth/reset-password").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"a@b.com\",\"newPassword\":\"Yeni-Sifre-2026!\"}"))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(authService);
    }

    @Test
    void legacyVerifyLink_stillWorks() throws Exception {
        when(authService.verifyEmail("tok")).thenReturn(ApiResponse.success("ok"));

        auth.perform(get("/api/auth/verify").param("token", "tok")).andExpect(status().isOk());
    }

    @Test
    void confirmEmailChange_withCode() throws Exception {
        UUID userId = UUID.randomUUID();
        when(accountService.confirmEmailChange(userId, "654321")).thenReturn(ApiResponse.success("ok"));
        when(accountService.confirmEmailChange(eq(userId), eq("000000")))
                .thenReturn(ApiResponse.error("Kod hatalı. 4 deneme hakkınız kaldı.", AuthService.CODE_INVALID));

        me.perform(post("/api/me/email/confirm").header("X-User-Id", userId.toString())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"654321\"}"))
                .andExpect(status().isOk());
        me.perform(post("/api/me/email/confirm").header("X-User-Id", userId.toString())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"000000\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Kod hatalı. 4 deneme hakkınız kaldı."));
    }

    @Test
    void requestEmailChange_tooSoon_429() throws Exception {
        UUID userId = UUID.randomUUID();
        doThrow(new CodeResendTooSoonException(30)).when(accountService).requestEmailChange(any(), any(), any());

        me.perform(post("/api/me/email").header("X-User-Id", userId.toString())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"newEmail\":\"n@b.com\",\"currentPassword\":\"pw\"}"))
                .andExpect(status().isTooManyRequests());
    }
}
