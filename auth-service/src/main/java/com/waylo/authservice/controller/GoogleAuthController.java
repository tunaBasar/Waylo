package com.waylo.authservice.controller;

import com.waylo.authservice.dto.ApiResponse;
import com.waylo.authservice.dto.AuthResponse;
import com.waylo.authservice.dto.GoogleLoginRequest;
import com.waylo.authservice.service.AuthService;
import com.waylo.authservice.service.google.GoogleAuthService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** Google sign-in (GOOGLE-SIGNIN-CONTRACT.md). With no configured client id every route answers 404. */
@RestController
public class GoogleAuthController {

    private final GoogleAuthService googleAuthService;

    public GoogleAuthController(GoogleAuthService googleAuthService) {
        this.googleAuthService = googleAuthService;
    }

    @PostMapping("/api/auth/google")
    public ResponseEntity<ApiResponse<AuthResponse>> signIn(@Valid @RequestBody GoogleLoginRequest request) {
        if (!googleAuthService.enabled()) return ResponseEntity.notFound().build();
        ApiResponse<AuthResponse> response = googleAuthService.signIn(request.idToken(), request.rememberMeOrDefault());
        if (response.success()) return ResponseEntity.ok(response);
        if (AuthService.LOCKED_MESSAGE.equals(response.message())) return ResponseEntity.status(429).body(response);
        return ResponseEntity.status(errorStatus(response.code())).body(response);
    }

    /** Signed in: link a Google account to the current customer (settings: "Google hesabını bağla"). */
    @PostMapping("/api/me/google")
    public ResponseEntity<ApiResponse<Void>> link(@RequestHeader("X-User-Id") UUID userId,
                                                  @Valid @RequestBody GoogleLoginRequest request) {
        if (!googleAuthService.enabled()) return ResponseEntity.notFound().build();
        ApiResponse<Void> response = googleAuthService.link(userId, request.idToken());
        if (response.success()) return ResponseEntity.ok(response);
        return ResponseEntity.status(errorStatus(response.code())).body(response);
    }

    /** Contract 1.5 codes: 403 role, 409 needs password / already linked, 422 e-mail not trusted, else 401. */
    static int errorStatus(String code) {
        if (code == null) return 401;
        return switch (code) {
            case GoogleAuthService.NOT_FOR_ROLE_CODE -> 403;
            case GoogleAuthService.LINK_NEEDS_PASSWORD_CODE, GoogleAuthService.ALREADY_LINKED_CODE,
                 GoogleAuthService.USER_HAS_GOOGLE_CODE -> 409;
            case GoogleAuthService.EMAIL_NOT_TRUSTED_CODE -> 422;
            default -> 401;
        };
    }

    /** Settings: is Google linked, and does the user have a password (needed before unlinking). */
    @GetMapping("/api/me/google")
    public ResponseEntity<ApiResponse<GoogleAuthService.Status>> status(@RequestHeader("X-User-Id") UUID userId) {
        if (!googleAuthService.enabled()) return ResponseEntity.notFound().build();
        return ResponseEntity.ok(ApiResponse.success("OK", googleAuthService.status(userId)));
    }

    @DeleteMapping("/api/me/google")
    public ResponseEntity<ApiResponse<Void>> unlink(@RequestHeader("X-User-Id") UUID userId) {
        if (!googleAuthService.enabled()) return ResponseEntity.notFound().build();
        ApiResponse<Void> response = googleAuthService.unlink(userId);
        if (response.success()) return ResponseEntity.ok(response);
        return ResponseEntity.status(409).body(response);
    }
}
