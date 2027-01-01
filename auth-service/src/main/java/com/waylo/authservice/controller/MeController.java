package com.waylo.authservice.controller;

import com.waylo.authservice.client.UserBusinessClient;
import com.waylo.authservice.dto.ApiResponse;
import com.waylo.authservice.dto.AuthResponse;
import com.waylo.authservice.dto.ChangePasswordRequest;
import com.waylo.authservice.dto.UpdateProfileRequest;
import com.waylo.authservice.dto.UserProfileResponse;
import com.waylo.authservice.service.AccountService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;
import com.waylo.authservice.dto.DeleteAccountRequest;
import com.waylo.authservice.dto.ChangeEmailRequest;
import com.waylo.authservice.dto.ConfirmEmailChangeRequest;

@RestController
@RequestMapping("/api/me")
public class MeController {

    private final AccountService accountService;

    private final com.waylo.authservice.service.AccountClosingGuard closingGuard;

    public MeController(AccountService accountService, com.waylo.authservice.service.AccountClosingGuard closingGuard) {
        this.accountService = accountService;
        this.closingGuard = closingGuard;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<UserProfileResponse>> getProfile(
            @RequestHeader("X-User-Id") UUID userId) {
        UserProfileResponse profile = accountService.getProfile(userId);
        return ResponseEntity.ok(ApiResponse.success("OK", profile));
    }

    @PatchMapping
    public ResponseEntity<ApiResponse<UserProfileResponse>> updateProfile(
            @RequestHeader("X-User-Id") UUID userId,
            @Valid @RequestBody UpdateProfileRequest req) {
        UserProfileResponse profile = accountService.updateProfile(userId, req);
        return ResponseEntity.ok(ApiResponse.success("Profil güncellendi", profile));
    }

    /** DECISIONS-3112 9.3: the signed-in user chose a language; mails and pushes follow it. */
    @org.springframework.web.bind.annotation.PutMapping("/language")
    public ResponseEntity<ApiResponse<UserProfileResponse>> updateLanguage(
            @RequestHeader("X-User-Id") UUID userId,
            @Valid @RequestBody com.waylo.authservice.dto.UpdateLanguageRequest req) {
        return ResponseEntity.ok(ApiResponse.success("Dil kaydedildi", accountService.updateLanguage(userId, req.language())));
    }

    @PostMapping("/password")
    public ResponseEntity<ApiResponse<AuthResponse>> changePassword(
            @RequestHeader("X-User-Id") UUID userId,
            @Valid @RequestBody ChangePasswordRequest req) {
        AuthResponse authResponse = accountService.changePassword(userId, req);
        return ResponseEntity.ok(ApiResponse.success("Şifre güncellendi", authResponse));
    }

    @PostMapping("/email")
    public ResponseEntity<ApiResponse<Void>> requestEmailChange(@RequestHeader("X-User-Id") UUID userId,
                                                                @Valid @RequestBody ChangeEmailRequest req) {
        accountService.requestEmailChange(userId, req.newEmail(), req.currentPassword());
        return ResponseEntity.accepted().body(ApiResponse.success(
                "Yeni adresinize 6 haneli bir kod gönderildi. Değişiklik kod onaylanınca geçerli olur."));
    }

    /** D72: confirms the e-mail change with the code sent to the new address. */
    @PostMapping("/email/confirm")
    public ResponseEntity<ApiResponse<Void>> confirmEmailChange(@RequestHeader("X-User-Id") UUID userId,
                                                                @Valid @RequestBody ConfirmEmailChangeRequest req) {
        ApiResponse<Void> response = accountService.confirmEmailChange(userId, req.code());
        return response.success() ? ResponseEntity.ok(response) : ResponseEntity.badRequest().body(response);
    }

    /** D144 1: what is still open before the account can be closed (paid orders ahead, unpaid orders, splits). */
    @GetMapping("/closing")
    public ResponseEntity<ApiResponse<UserBusinessClient.Business>> closingCheck(@RequestHeader("X-User-Id") UUID userId) {
        return ResponseEntity.ok(ApiResponse.success("OK", closingGuard.check(userId)));
    }

    /**
     * D144 1: refused with 409 OPEN_BUSINESS and the list while a paid service is ahead or a paid share waits; no way
     * around it by API. Without an answer from package-booking nothing is deleted (503). Unpaid orders are cancelled after.
     */
    @DeleteMapping
    public ResponseEntity<ApiResponse<UserBusinessClient.Business>> deleteAccount(@RequestHeader("X-User-Id") UUID userId,
                                              @Valid @RequestBody DeleteAccountRequest req) {
        UserBusinessClient.Business open = closingGuard.check(userId);
        if (open.blocking()) {
            return ResponseEntity.status(org.springframework.http.HttpStatus.CONFLICT).body(new ApiResponse<>(false,
                    "Hesabınızı kapatmadan önce açık siparişlerinizi tamamlayın ya da iptal edin.", open, "OPEN_BUSINESS"));
        }
        accountService.deleteAccount(userId, req.password());
        closingGuard.closeUnpaid(userId);
        return ResponseEntity.noContent().build();
    }
}
