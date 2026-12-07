package com.waylo.authservice.service;

import com.waylo.authservice.config.JwtUtil;
import com.waylo.authservice.domain.User;
import com.waylo.authservice.dto.*;
import com.waylo.authservice.exception.DuplicateRegistrationException;
import com.waylo.authservice.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Locale;
import java.util.UUID;

@Service
public class AuthService {

    public static final String LOCKED_MESSAGE = "Çok fazla hatalı giriş. Lütfen daha sonra tekrar deneyin.";

    public static final String EMAIL_NOT_VERIFIED_CODE = "EMAIL_NOT_VERIFIED";
    public static final String EMAIL_NOT_VERIFIED_MESSAGE =
            "E-posta adresiniz doğrulanmamış. Lütfen e-postanızdaki bağlantıya tıklayın.";

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtUtil jwtUtil;
    private final AccountEventPublisher eventPublisher;
    private final RefreshTokenService refreshTokenService;

    @Value("${waylo.verification.expiration-hours}")
    private int verificationExpirationHours;

    @Value("${waylo.reset.expiration-hours}")
    private int resetExpirationHours;

    @Value("${waylo.login.max-attempts:5}")
    private int maxLoginAttempts;

    @Value("${waylo.login.lock-minutes:15}")
    private int lockMinutes;

    public AuthService(UserRepository userRepository, PasswordEncoder passwordEncoder,
                       JwtUtil jwtUtil, AccountEventPublisher eventPublisher,
                       RefreshTokenService refreshTokenService) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtUtil = jwtUtil;
        this.eventPublisher = eventPublisher;
        this.refreshTokenService = refreshTokenService;
    }

    // ------------------------------------------------------------------
    // Email normalization helpers (Task B)
    // ------------------------------------------------------------------

    private static String normalizeEmail(String email) {
        if (email == null) {
            return null;
        }
        return email.trim().toLowerCase(Locale.ROOT);
    }

    // ------------------------------------------------------------------
    // Registration
    // ------------------------------------------------------------------

    @Transactional
    public ApiResponse<RegisterResponse> register(RegisterRequest request) {
        String normalized = normalizeEmail(request.email());
        if (userRepository.existsByEmailIgnoreCase(normalized)) {
            throw new DuplicateRegistrationException("Bu e-posta adresi zaten kullanılıyor");
        }

        User user = new User();
        user.setFirstName(request.firstName());
        user.setLastName(request.lastName());
        user.setEmail(normalized);
        user.setPassword(passwordEncoder.encode(request.password()));
        user.setVerificationToken(UUID.randomUUID().toString());
        user.setVerificationTokenExpiry(LocalDateTime.now().plusHours(verificationExpirationHours));

        user = userRepository.save(user);
        log.info("User registered: {}", user.getEmail());

        // Send verification email via Kafka
        publishAuthEvent("VERIFICATION", user, user.getVerificationToken());

        // No tokens until the email is verified
        return ApiResponse.success("Kayıt başarılı! Lütfen e-postanızı doğrulayın.",
                new RegisterResponse(user.getEmail(), user.isEmailVerified()));
    }

    // ------------------------------------------------------------------
    // Login with brute-force lockout (Task A)
    // ------------------------------------------------------------------

    @Transactional
    public ApiResponse<AuthResponse> login(LoginRequest request) {
        String normalized = normalizeEmail(request.email());
        User user = userRepository.findByEmailIgnoreCase(normalized)
                .orElse(null);

        // 1. Unknown user -> same generic error (don't reveal existence)
        if (user == null || user.getDeletedAt() != null) {
            return ApiResponse.error("E-posta veya şifre hatalı");
        }

        // 2. Locked user -> reject without checking password
        LocalDateTime now = LocalDateTime.now();
        if (user.getLockedUntil() != null && user.getLockedUntil().isAfter(now)) {
            return ApiResponse.error(LOCKED_MESSAGE);
        }

        // 3. Wrong password -> increment counter; lock if threshold reached
        if (!passwordEncoder.matches(request.password(), user.getPassword())) {
            user.setFailedLoginAttempts(user.getFailedLoginAttempts() + 1);
            if (user.getFailedLoginAttempts() >= maxLoginAttempts) {
                user.setLockedUntil(now.plusMinutes(lockMinutes));
                user.setFailedLoginAttempts(0);
            }
            userRepository.save(user);
            return ApiResponse.error("E-posta veya şifre hatalı");
        }

        // 4. Correct password -> clear counters if they were dirty, then issue tokens
        if (user.getFailedLoginAttempts() != 0 || user.getLockedUntil() != null) {
            user.setFailedLoginAttempts(0);
            user.setLockedUntil(null);
            userRepository.save(user);
        }

        if (!user.isEmailVerified()) {
            return ApiResponse.error(EMAIL_NOT_VERIFIED_MESSAGE, EMAIL_NOT_VERIFIED_CODE);
        }

        String token = jwtUtil.generateToken(user.getId(), user.getEmail(), user.getRole().name());
        String refreshToken = refreshTokenService.issue(user.getId(), null);

        AuthResponse response = new AuthResponse(
                token, refreshToken, user.getId(), user.getEmail(),
                user.getFirstName(), user.getLastName(),
                user.getRole().name(), user.isEmailVerified()
        );

        log.info("User logged in: {}", user.getEmail());
        return ApiResponse.success("Giriş başarılı", response);
    }

    // ------------------------------------------------------------------
    // Email verification
    // ------------------------------------------------------------------

    @Transactional
    public ApiResponse<Void> verifyEmail(String token) {
        User user = userRepository.findByVerificationToken(token)
                .orElse(null);

        if (user == null || user.getDeletedAt() != null) {
            return ApiResponse.error("Geçersiz doğrulama bağlantısı");
        }

        if (user.getVerificationTokenExpiry().isBefore(LocalDateTime.now())) {
            return ApiResponse.error("Doğrulama bağlantısının süresi dolmuş. Lütfen yeni bağlantı isteyin.");
        }

        if (user.getPendingEmail() != null) {
            return confirmEmailChange(user);
        }

        user.setEmailVerified(true);
        user.setVerificationToken(null);
        user.setVerificationTokenExpiry(null);
        userRepository.save(user);

        // Send welcome email
        publishAuthEvent("WELCOME", user, null);

        log.info("Email verified for user: {}", user.getEmail());
        return ApiResponse.success("E-posta başarıyla doğrulandı!");
    }

    /**
     * Email change confirmation (the link was sent to the new address). Switches the email, revokes every refresh token
     * so all sessions must log in again with the new address, and emits USER_UPDATED so crm-service follows.
     */
    private ApiResponse<Void> confirmEmailChange(User user) {
        String newEmail = user.getPendingEmail();
        user.setPendingEmail(null);
        user.setVerificationToken(null);
        user.setVerificationTokenExpiry(null);
        if (userRepository.existsByEmailIgnoreCase(newEmail)) {
            userRepository.save(user);
            return ApiResponse.error("Bu e-posta adresi zaten kullanılıyor");
        }
        user.setEmail(newEmail);
        user.setEmailVerified(true);
        userRepository.save(user);
        refreshTokenService.revokeAll(user.getId());
        publishAuthEvent("USER_UPDATED", user, null);
        log.info("Email changed for user {}", user.getId());
        return ApiResponse.success("E-posta adresiniz güncellendi. Lütfen yeni adresinizle giriş yapın.");
    }

    // ------------------------------------------------------------------
    // Resend verification (Task B: normalize email)
    // ------------------------------------------------------------------

    @Transactional
    public ApiResponse<Void> resendVerification(String email) {
        String normalized = normalizeEmail(email);
        User user = userRepository.findByEmailIgnoreCase(normalized).orElse(null);

        if (user == null) {
            return ApiResponse.success("Eğer hesabınız varsa, doğrulama bağlantısı gönderildi.");
        }

        if (user.isEmailVerified()) {
            return ApiResponse.error("E-posta zaten doğrulanmış");
        }

        user.setVerificationToken(UUID.randomUUID().toString());
        user.setVerificationTokenExpiry(LocalDateTime.now().plusHours(verificationExpirationHours));
        userRepository.save(user);

        publishAuthEvent("VERIFICATION", user, user.getVerificationToken());

        return ApiResponse.success("Doğrulama bağlantısı tekrar gönderildi");
    }

    // ------------------------------------------------------------------
    // Forgot password (Task B: normalize email)
    // ------------------------------------------------------------------

    @Transactional
    public ApiResponse<Void> forgotPassword(ForgotPasswordRequest request) {
        String normalized = normalizeEmail(request.email());
        User user = userRepository.findByEmailIgnoreCase(normalized).orElse(null);

        // Don't reveal whether the email exists
        if (user == null) {
            return ApiResponse.success("Eğer hesabınız varsa, şifre sıfırlama bağlantısı gönderildi.");
        }

        user.setResetToken(UUID.randomUUID().toString());
        user.setResetTokenExpiry(LocalDateTime.now().plusHours(resetExpirationHours));
        userRepository.save(user);

        publishAuthEvent("PASSWORD_RESET", user, user.getResetToken());

        log.info("Password reset requested for: {}", user.getEmail());
        return ApiResponse.success("Şifre sıfırlama bağlantısı e-postanıza gönderildi");
    }

    // ------------------------------------------------------------------
    // Reset password (clears lockout + revokes all sessions)
    // ------------------------------------------------------------------

    @Transactional
    public ApiResponse<Void> resetPassword(ResetPasswordRequest request) {
        User user = userRepository.findByResetToken(request.token())
                .orElse(null);

        if (user == null) {
            return ApiResponse.error("Geçersiz sıfırlama bağlantısı");
        }

        if (user.getResetTokenExpiry().isBefore(LocalDateTime.now())) {
            return ApiResponse.error("Sıfırlama bağlantısının süresi dolmuş");
        }

        user.setPassword(passwordEncoder.encode(request.newPassword()));
        user.setResetToken(null);
        user.setResetTokenExpiry(null);
        // Clear lockout state
        user.setFailedLoginAttempts(0);
        user.setLockedUntil(null);
        userRepository.save(user);

        // Revoke all existing sessions (stolen sessions die)
        refreshTokenService.revokeAll(user.getId());

        log.info("Password reset for user: {}", user.getEmail());
        return ApiResponse.success("Şifreniz başarıyla güncellendi");
    }

    public ApiResponse<AuthResponse> refreshToken(String refreshTokenStr) {
        RotationResult result;
        try {
            result = refreshTokenService.rotate(refreshTokenStr);
        } catch (InvalidRefreshTokenException e) {
            return ApiResponse.error("Geçersiz yenileme anahtarı");
        }

        String userId = result.userId().toString();
        User user = userRepository.findById(result.userId()).orElse(null);

        if (user == null || user.getDeletedAt() != null) {
            return ApiResponse.error("Kullanıcı bulunamadı");
        }

        if (!user.isEmailVerified()) {
            refreshTokenService.revokeAll(user.getId());
            return ApiResponse.error(EMAIL_NOT_VERIFIED_MESSAGE, EMAIL_NOT_VERIFIED_CODE);
        }

        String newToken = jwtUtil.generateToken(user.getId(), user.getEmail(), user.getRole().name());

        AuthResponse response = new AuthResponse(
                newToken, result.newRefreshToken(), user.getId(), user.getEmail(),
                user.getFirstName(), user.getLastName(),
                user.getRole().name(), user.isEmailVerified()
        );

        return ApiResponse.success("Oturum yenilendi", response);
    }

    @Transactional
    public ApiResponse<Void> logout(UUID userId) {
        refreshTokenService.revokeAll(userId);
        log.info("Logout: user {}", userId);
        return ApiResponse.success("Çıkış yapıldı");
    }

    @Transactional
    public ApiResponse<Void> logoutByToken(String refreshToken) {
        refreshTokenService.revokeByToken(refreshToken);
        return ApiResponse.success("Çıkış yapıldı");
    }

    /** Written to the transactional outbox, so the event commits (or rolls back) with the user change. */
    private void publishAuthEvent(String eventType, User user, String token) {
        eventPublisher.publish(new AccountService.AuthEvent(
                eventType, user.getId(), user.getEmail(), user.getFullName(), token));
        log.info("Queued auth event: type={}, userId={}", eventType, user.getId());
    }
}
