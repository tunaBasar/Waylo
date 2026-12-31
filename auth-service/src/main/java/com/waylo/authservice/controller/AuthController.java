package com.waylo.authservice.controller;

import com.waylo.authservice.dto.*;
import com.waylo.authservice.exception.DuplicateRegistrationException;
import com.waylo.authservice.service.AuthService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/register")
    public ResponseEntity<ApiResponse<RegisterResponse>> register(@Valid @RequestBody RegisterRequest request) {
        try {
            ApiResponse<RegisterResponse> response = authService.register(request);
            return response.success()
                    ? ResponseEntity.ok(response)
                    : ResponseEntity.badRequest().body(response);
        } catch (DuplicateRegistrationException exception) {
            return ResponseEntity.status(409).body(ApiResponse.error(exception.getMessage()));
        }
    }

    @PostMapping("/login")
    public ResponseEntity<ApiResponse<AuthResponse>> login(@Valid @RequestBody LoginRequest request,
            @RequestHeader(value = "X-Client-Ip", required = false) String clientIp) {
        ApiResponse<AuthResponse> response = authService.login(request, clientIp);
        if (response.success()) {
            return ResponseEntity.ok(response);
        }
        // Task A: distinguish 429 (locked) from 401 (wrong creds)
        if (com.waylo.authservice.service.AuthService.LOCKED_MESSAGE.equals(response.message())) {
            return ResponseEntity.status(429).body(response);
        }
        if (AuthService.EMAIL_NOT_VERIFIED_CODE.equals(response.code())) {
            return ResponseEntity.status(403).body(response);
        }
        return ResponseEntity.status(401).body(response);
    }

    /** @deprecated D72: links are no longer sent; kept for links already delivered (valid 24 h). Use POST /verify-email. */
    @Deprecated
    @GetMapping("/verify")
    public ResponseEntity<ApiResponse<Void>> verifyEmail(@RequestParam String token) {
        ApiResponse<Void> response = authService.verifyEmail(token);
        return response.success()
                ? ResponseEntity.ok(response)
                : ResponseEntity.badRequest().body(response);
    }

    /** D72: verifies the e-mail with the 6-digit code and signs the user in (same body as login). */
    @PostMapping("/verify-email")
    public ResponseEntity<ApiResponse<AuthResponse>> verifyEmailCode(@Valid @RequestBody VerifyEmailRequest request) {
        ApiResponse<AuthResponse> response = authService.verifyEmailCode(request);
        return response.success()
                ? ResponseEntity.ok(response)
                : ResponseEntity.badRequest().body(response);
    }

    @PostMapping("/resend-verification")
    public ResponseEntity<ApiResponse<Void>> resendVerification(
            @RequestBody(required = false) ResendVerificationRequest body,
            @RequestParam(value = "email", required = false) String emailParam) {
        String email = body != null ? body.email() : emailParam;
        if (email == null || email.isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("E-posta gerekli"));
        }
        return ResponseEntity.ok(authService.resendVerification(email));
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<ApiResponse<Void>> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {
        return ResponseEntity.ok(authService.forgotPassword(request));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<ApiResponse<Void>> resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        ApiResponse<Void> response = authService.resetPassword(request);
        return response.success()
                ? ResponseEntity.ok(response)
                : ResponseEntity.badRequest().body(response);
    }

    @PostMapping("/refresh")
    public ResponseEntity<ApiResponse<AuthResponse>> refreshToken(
            @RequestBody(required = false) Map<String, String> body) {
        // Task C: null or missing body / refreshToken -> 401
        if (body == null || body.get("refreshToken") == null) {
            return ResponseEntity.status(401)
                    .body(ApiResponse.error("Geçersiz yenileme anahtarı"));
        }
        String refreshTokenStr = body.get("refreshToken");
        ApiResponse<AuthResponse> response = authService.refreshToken(refreshTokenStr);
        return response.success()
                ? ResponseEntity.ok(response)
                : ResponseEntity.status(AuthService.EMAIL_NOT_VERIFIED_CODE.equals(response.code()) ? 403 : 401)
                        .body(response);
    }

    @PostMapping("/logout")
    public ResponseEntity<ApiResponse<Void>> logout(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestBody(required = false) Map<String, String> body) {

        String refreshTokenStr = (body != null) ? (String) body.get("refreshToken") : null;

        if (userId != null) {
            return ResponseEntity.ok(authService.logout(userId));
        }

        // Gateway strips X-User-Id, so fall back to revoking the token's family
        return ResponseEntity.ok(authService.logoutByToken(refreshTokenStr));
    }

    @GetMapping("/health")
    public ResponseEntity<String> health() {
        return ResponseEntity.ok("Auth service is running");
    }
}
