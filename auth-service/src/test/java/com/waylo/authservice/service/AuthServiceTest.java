package com.waylo.authservice.service;

import com.waylo.authservice.config.JwtUtil;
import com.waylo.authservice.domain.EmailCodePurpose;
import com.waylo.authservice.domain.User;
import com.waylo.authservice.dto.*;
import com.waylo.authservice.exception.DuplicateRegistrationException;
import com.waylo.authservice.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class AuthServiceTest {

    private static final UUID USER_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");

    @Mock private UserRepository userRepository;
    @Mock private PasswordEncoder passwordEncoder;
    @Mock private JwtUtil jwtUtil;
    @Mock private AccountEventPublisher eventPublisher;
    @Mock private RefreshTokenService refreshTokenService;
    @Mock private EmailCodeService emailCodeService;

    private AuthService authService;

    @BeforeEach
    void setUp() {
        authService = new AuthService(
                userRepository, passwordEncoder, jwtUtil,
                eventPublisher, refreshTokenService, emailCodeService, new LoginAttempts(5, 15)
        );
        ReflectionTestUtils.setField(authService, "verificationExpirationHours", 24);
        ReflectionTestUtils.setField(authService, "resetExpirationHours", 1);
        ReflectionTestUtils.setField(authService, "maxLoginAttempts", 5);
        ReflectionTestUtils.setField(authService, "lockMinutes", 15);
        lenient().when(jwtUtil.generateToken(any(UUID.class), any(String.class), any(String.class)))
                .thenReturn("fake.jwt.token");
        lenient().when(refreshTokenService.issue(any(UUID.class), any(), anyBoolean()))
                .thenReturn("fake.refresh.token");
        lenient().when(emailCodeService.issue(any(UUID.class), any(EmailCodePurpose.class)))
                .thenReturn("123456");
    }

    // ==================== login ====================

    @Nested
    @DisplayName("Login")
    class LoginTests {

        @Test
        @DisplayName("Unknown email -> generic error, no save")
        void unknownEmail_errorNoSave() {
            LoginRequest req = new LoginRequest("nonexistent@example.com", "password");
            when(userRepository.findByEmailIgnoreCase("nonexistent@example.com"))
                    .thenReturn(Optional.empty());

            ApiResponse<AuthResponse> result = authService.login(req);

            assertFalse(result.success());
            assertEquals("E-posta veya şifre hatalı", result.message());
            verify(userRepository, never()).save(any());
        }

        @Test
        @DisplayName("Wrong password 4 times increments, 5th sets lockedUntil and resets counter")
        void wrongPasswordFiveTimes_locked() {
            User user = createLockedUser(null, 0);
            when(userRepository.findByEmailIgnoreCase("test@example.com"))
                    .thenReturn(Optional.of(user));
            when(passwordEncoder.matches("wrong", "hashed"))
                    .thenReturn(false);

            for (int i = 1; i <= 4; i++) {
                authService.login(new LoginRequest("test@example.com", "wrong"));
            }

            // After 4 wrong: failedLoginAttempts = 4, lockedUntil = null
            assertEquals(4, user.getFailedLoginAttempts());
            assertNull(user.getLockedUntil());

            // 5th wrong -> lock (counter resets to 0, lockedUntil set)
            authService.login(new LoginRequest("test@example.com", "wrong"));

            assertEquals(0, user.getFailedLoginAttempts());
            assertNotNull(user.getLockedUntil());
            assertTrue(user.getLockedUntil().isAfter(LocalDateTime.now()));
            verify(userRepository, times(5)).save(any());
        }

        @Test
        @DisplayName("01.01.2027: a stranger's five wrong tries lock only the stranger's address, the customer still signs in")
        void strangerCannotLockTheCustomerOut() {
            ReflectionTestUtils.setField(authService, "accountMaxAttempts", 20);
            User user = createLockedUser(null, 0);
            when(userRepository.findByEmailIgnoreCase("test@example.com")).thenReturn(Optional.of(user));
            when(passwordEncoder.matches("wrong", "hashed")).thenReturn(false);
            lenient().when(passwordEncoder.matches("correct", "hashed")).thenReturn(true);
            user.setEmailVerified(true);
            for (int i = 0; i < 5; i++) authService.login(new LoginRequest("test@example.com", "wrong"), "6.6.6.6");
            // the stranger's address is locked out, even with the right password
            assertEquals(AuthService.LOCKED_MESSAGE, authService.login(new LoginRequest("test@example.com", "correct"), "6.6.6.6").message());
            // the customer from home is not
            assertTrue(authService.login(new LoginRequest("test@example.com", "correct"), "1.2.3.4").success());
            assertNull(user.getLockedUntil());
        }

        @Test
        @DisplayName("01.01.2027: guessing from many addresses still locks the whole account at account-max-attempts")
        void manyAddressesLockTheAccountAtTheHigherNumber() {
            ReflectionTestUtils.setField(authService, "accountMaxAttempts", 20);
            User user = createLockedUser(null, 0);
            when(userRepository.findByEmailIgnoreCase("test@example.com")).thenReturn(Optional.of(user));
            when(passwordEncoder.matches("wrong", "hashed")).thenReturn(false);
            for (int i = 0; i < 19; i++) authService.login(new LoginRequest("test@example.com", "wrong"), "10.0.0." + (i / 4));
            assertNull(user.getLockedUntil());
            authService.login(new LoginRequest("test@example.com", "wrong"), "10.0.9.9");
            assertNotNull(user.getLockedUntil());
            assertEquals(AuthService.LOCKED_MESSAGE, authService.login(new LoginRequest("test@example.com", "wrong"), "1.2.3.4").message());
        }

        @Test
        @DisplayName("01.01.2027: one address still stops after five wrong tries, as fast as before")
        void oneAddressStopsAfterFive() {
            ReflectionTestUtils.setField(authService, "accountMaxAttempts", 20);
            User user = createLockedUser(null, 0);
            when(userRepository.findByEmailIgnoreCase("test@example.com")).thenReturn(Optional.of(user));
            when(passwordEncoder.matches("wrong", "hashed")).thenReturn(false);
            for (int i = 0; i < 5; i++) authService.login(new LoginRequest("test@example.com", "wrong"), "6.6.6.6");
            ApiResponse<AuthResponse> sixth = authService.login(new LoginRequest("test@example.com", "guess6"), "6.6.6.6");
            assertEquals(AuthService.LOCKED_MESSAGE, sixth.message());
            verify(passwordEncoder, never()).matches(eq("guess6"), any()); // the password is not even checked
        }

        @Test
        @DisplayName("Locked user with CORRECT password -> LOCKED_MESSAGE, passwordEncoder.matches never called")
        void lockedUser_correctPassword_stillLocked() {
            User user = createLockedUser(
                    LocalDateTime.now().plusMinutes(10),  // locked for 10 more minutes
                    0
            );
            when(userRepository.findByEmailIgnoreCase("test@example.com"))
                    .thenReturn(Optional.of(user));
            // passwordEncoder.matches should NOT be called at all
            lenient().when(passwordEncoder.matches("correct", "hashed")).thenReturn(true);

            ApiResponse<AuthResponse> result = authService.login(
                    new LoginRequest("test@example.com", "correct"));

            assertFalse(result.success());
            assertEquals(AuthService.LOCKED_MESSAGE, result.message());
            verify(passwordEncoder, never()).matches(any(), any());
            verify(userRepository, never()).save(any());
        }

        @Test
        @DisplayName("Expired lock + correct password -> success and counters cleared")
        void expiredLock_correctPassword_success() {
            User user = createLockedUser(
                    LocalDateTime.now().minusMinutes(10),  // lock expired
                    2
            );
            when(userRepository.findByEmailIgnoreCase("test@example.com"))
                    .thenReturn(Optional.of(user));
            when(passwordEncoder.matches("correct", "hashed")).thenReturn(true);

            ApiResponse<AuthResponse> result = authService.login(
                    new LoginRequest("test@example.com", "correct"));

            assertTrue(result.success());
            ArgumentCaptor<User> savedCaptor = ArgumentCaptor.forClass(User.class);
            verify(userRepository).save(savedCaptor.capture());
            User saved = savedCaptor.getValue();
            assertEquals(0, saved.getFailedLoginAttempts());
            assertNull(saved.getLockedUntil());
        }

        @Test
        @DisplayName("Login with normalized email (mixed case) finds existing user")
        void login_normalizesEmail() {
            User user = createUser(USER_ID, "TEST@EXAMPLE.COM", "hashed", null, 0);
            when(userRepository.findByEmailIgnoreCase("test@example.com"))
                    .thenReturn(Optional.of(user));
            when(passwordEncoder.matches("correct", "hashed")).thenReturn(true);

            ApiResponse<AuthResponse> result = authService.login(
                    new LoginRequest("  TEST@EXAMPLE.COM  ", "correct"));

            assertTrue(result.success());
            // save is NOT called because counters are already clean
            verify(userRepository, never()).save(any());
        }

        @Test
        @DisplayName("rememberMe true -> 30-day family, missing -> 12-hour family (D73)")
        void login_passesRememberMeToTheFamily() {
            User user = createUser(USER_ID, "test@example.com", "hashed", null, 0);
            when(userRepository.findByEmailIgnoreCase("test@example.com")).thenReturn(Optional.of(user));
            when(passwordEncoder.matches("correct", "hashed")).thenReturn(true);

            authService.login(new LoginRequest("test@example.com", "correct", true));
            authService.login(new LoginRequest("test@example.com", "correct"));

            verify(refreshTokenService).issue(USER_ID, null, true);
            verify(refreshTokenService).issue(USER_ID, null, false);
        }
    }

    // ==================== register ====================

    @Nested
    @DisplayName("Register")
    class RegisterTests {

        @Test
        @DisplayName("Register stores lowercase trimmed email")
        void register_storesNormalizedEmail() {
            when(userRepository.existsByEmailIgnoreCase("test@example.com"))
                    .thenReturn(false);
            when(passwordEncoder.encode("pass123")).thenReturn("hashed");
            User saved = createUser(USER_ID, "TEST@EXAMPLE.COM", "hashed", null, 0);
            when(userRepository.save(any(User.class))).thenReturn(saved);

            RegisterRequest req = new RegisterRequest("John", "Doe", "  TEST@EXAMPLE.COM  ", "pass123");
            ApiResponse<RegisterResponse> result = authService.register(req);

            assertTrue(result.success());
            ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
            verify(userRepository).save(captor.capture());
            assertEquals("test@example.com", captor.getValue().getEmail());
        }

        @Test
        @DisplayName("Register returns no tokens and emailVerified=false")
        void register_noTokens() {
            when(userRepository.existsByEmailIgnoreCase("test@example.com")).thenReturn(false);
            when(passwordEncoder.encode("pass123")).thenReturn("hashed");
            User saved = createUser(USER_ID, "test@example.com", "hashed", null, 0);
            saved.setEmailVerified(false);
            when(userRepository.save(any(User.class))).thenReturn(saved);

            ApiResponse<RegisterResponse> result = authService.register(
                    new RegisterRequest("John", "Doe", "test@example.com", "pass123"));

            assertTrue(result.success());
            assertEquals("test@example.com", result.data().email());
            assertFalse(result.data().emailVerified());
            verify(jwtUtil, never()).generateToken(any(), any(), any());
            verify(refreshTokenService, never()).issue(any(), any(), anyBoolean());
        }

        @Test
        @DisplayName("Register mails a 6-digit code, not a link (D72)")
        void register_sendsVerificationCode() {
            when(userRepository.existsByEmailIgnoreCase("test@example.com")).thenReturn(false);
            when(passwordEncoder.encode("pass123")).thenReturn("hashed");
            User saved = createUser(USER_ID, "test@example.com", "hashed", null, 0);
            saved.setEmailVerified(false);
            when(userRepository.save(any(User.class))).thenReturn(saved);

            authService.register(new RegisterRequest("John", "Doe", "test@example.com", "pass123"));

            verify(emailCodeService).issue(USER_ID, EmailCodePurpose.VERIFY_EMAIL);
            ArgumentCaptor<AccountService.AuthEvent> ev = ArgumentCaptor.forClass(AccountService.AuthEvent.class);
            verify(eventPublisher).publish(ev.capture());
            assertEquals("VERIFICATION_CODE", ev.getValue().eventType());
            assertEquals("123456", ev.getValue().token());
            assertNull(saved.getVerificationToken());
        }

        @Test
        @DisplayName("Rejects existing 'A@B.com' when 'a@b.com' exists (case insensitive)")
        void register_caseInsensitiveReject() {
            when(userRepository.existsByEmailIgnoreCase("a@b.com")).thenReturn(true);

            RegisterRequest req = new RegisterRequest("John", "Doe", "A@B.COM", "pass123");
            DuplicateRegistrationException exception = assertThrows(
                    DuplicateRegistrationException.class, () -> authService.register(req));

            assertEquals("Bu e-posta adresi zaten kullanılıyor", exception.getMessage());
            verify(userRepository, never()).save(any());
        }
    }

    // ==================== resetPassword ====================

    @Nested
    @DisplayName("Reset password")
    class ResetPasswordTests {

        @Test
        @DisplayName("Reset success with the code clears lockout and calls revokeAll")
        void resetSuccess_clearsLockoutAndRevokes() {
            User user = createUser(USER_ID, "test@example.com", "hashed", null, 0);
            user.setFailedLoginAttempts(5);
            user.setLockedUntil(LocalDateTime.now().plusMinutes(10));

            when(userRepository.findByEmailIgnoreCase("test@example.com"))
                    .thenReturn(Optional.of(user));
            when(emailCodeService.verify(USER_ID, EmailCodePurpose.RESET_PASSWORD, "123456"))
                    .thenReturn(new EmailCodeService.Outcome(true, null));
            when(passwordEncoder.encode("newpass")).thenReturn("newhashed");

            ResetPasswordRequest req = new ResetPasswordRequest("Test@Example.com", "123456", "newpass");
            ApiResponse<Void> result = authService.resetPassword(req);

            assertTrue(result.success());
            assertEquals("newhashed", user.getPassword());
            assertEquals(0, user.getFailedLoginAttempts());
            assertNull(user.getLockedUntil());
            ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
            verify(userRepository).save(captor.capture());
            assertEquals(0, captor.getValue().getFailedLoginAttempts());
            assertNull(captor.getValue().getLockedUntil());
            verify(refreshTokenService).revokeAll(USER_ID);
        }

        @Test
        @DisplayName("Wrong reset code -> Turkish error, password unchanged, sessions kept")
        void resetWrongCode_keepsPassword() {
            User user = createUser(USER_ID, "test@example.com", "hashed", null, 0);
            when(userRepository.findByEmailIgnoreCase("test@example.com")).thenReturn(Optional.of(user));
            when(emailCodeService.verify(USER_ID, EmailCodePurpose.RESET_PASSWORD, "000000"))
                    .thenReturn(new EmailCodeService.Outcome(false, "Kod hatalı. 4 deneme hakkınız kaldı."));

            ApiResponse<Void> result = authService.resetPassword(
                    new ResetPasswordRequest("test@example.com", "000000", "newpass"));

            assertFalse(result.success());
            assertEquals("Kod hatalı. 4 deneme hakkınız kaldı.", result.message());
            assertEquals(AuthService.CODE_INVALID, result.code());
            assertEquals("hashed", user.getPassword());
            verify(refreshTokenService, never()).revokeAll(any());
        }
    }

    // ==================== verifyEmailCode (D72) ====================

    @Nested
    @DisplayName("Verify e-mail with code")
    class VerifyEmailCodeTests {

        @Test
        @DisplayName("Right code verifies, sends WELCOME and signs the user in with the rememberMe family")
        void rightCode_signsIn() {
            User user = createUser(USER_ID, "test@example.com", "hashed", null, 0);
            user.setEmailVerified(false);
            when(userRepository.findByEmailIgnoreCase("test@example.com")).thenReturn(Optional.of(user));
            when(emailCodeService.verify(USER_ID, EmailCodePurpose.VERIFY_EMAIL, "123456"))
                    .thenReturn(new EmailCodeService.Outcome(true, null));

            ApiResponse<AuthResponse> result = authService.verifyEmailCode(
                    new VerifyEmailRequest("TEST@example.com", "123456", true));

            assertTrue(result.success());
            assertTrue(user.isEmailVerified());
            assertEquals("fake.jwt.token", result.data().token());
            assertEquals("fake.refresh.token", result.data().refreshToken());
            verify(refreshTokenService).issue(USER_ID, null, true);
            ArgumentCaptor<AccountService.AuthEvent> ev = ArgumentCaptor.forClass(AccountService.AuthEvent.class);
            verify(eventPublisher).publish(ev.capture());
            assertEquals("WELCOME", ev.getValue().eventType());
        }

        @Test
        @DisplayName("Wrong code -> error with remaining attempts, no tokens")
        void wrongCode_noTokens() {
            User user = createUser(USER_ID, "test@example.com", "hashed", null, 0);
            user.setEmailVerified(false);
            when(userRepository.findByEmailIgnoreCase("test@example.com")).thenReturn(Optional.of(user));
            when(emailCodeService.verify(USER_ID, EmailCodePurpose.VERIFY_EMAIL, "999999"))
                    .thenReturn(new EmailCodeService.Outcome(false, "Kod hatalı. 3 deneme hakkınız kaldı."));

            ApiResponse<AuthResponse> result = authService.verifyEmailCode(
                    new VerifyEmailRequest("test@example.com", "999999", null));

            assertFalse(result.success());
            assertEquals("Kod hatalı. 3 deneme hakkınız kaldı.", result.message());
            assertFalse(user.isEmailVerified());
            verify(refreshTokenService, never()).issue(any(), any(), anyBoolean());
        }

        @Test
        @DisplayName("Unknown e-mail -> expired-code message, no code lookup")
        void unknownEmail_expiredMessage() {
            when(userRepository.findByEmailIgnoreCase("nobody@example.com")).thenReturn(Optional.empty());

            ApiResponse<AuthResponse> result = authService.verifyEmailCode(
                    new VerifyEmailRequest("nobody@example.com", "123456", null));

            assertFalse(result.success());
            assertEquals(EmailCodeService.EXPIRED_MESSAGE, result.message());
            verifyNoInteractions(emailCodeService);
        }
    }

    // ==================== resendVerification ====================

    @Nested
    @DisplayName("Resend verification")
    class ResendVerificationTests {

        @Test
        @DisplayName("Resend with mixed-case email finds user via ignoreCase")
        void resend_normalizesEmail() {
            User user = createUser(USER_ID, "TEST@EXAMPLE.COM", "hashed", null, 0);
            user.setEmailVerified(false);
            when(userRepository.findByEmailIgnoreCase("test@example.com"))
                    .thenReturn(Optional.of(user));

            ApiResponse<Void> result = authService.resendVerification("  TEST@EXAMPLE.COM  ");

            assertTrue(result.success());
            verify(emailCodeService).issue(USER_ID, EmailCodePurpose.VERIFY_EMAIL);
        }

        @Test
        @DisplayName("Unknown e-mail -> 200 without issuing a code (no enumeration)")
        void resend_unknownEmail_success() {
            when(userRepository.findByEmailIgnoreCase("nobody@example.com")).thenReturn(Optional.empty());

            assertTrue(authService.resendVerification("nobody@example.com").success());
            verifyNoInteractions(emailCodeService);
        }

        @Test
        @DisplayName("Within 60 s -> CodeResendTooSoonException propagates (429 in the controller)")
        void resend_tooSoon_propagates() {
            User user = createUser(USER_ID, "test@example.com", "hashed", null, 0);
            user.setEmailVerified(false);
            when(userRepository.findByEmailIgnoreCase("test@example.com")).thenReturn(Optional.of(user));
            when(emailCodeService.issue(USER_ID, EmailCodePurpose.VERIFY_EMAIL))
                    .thenThrow(new CodeResendTooSoonException(42));

            assertThrows(CodeResendTooSoonException.class, () -> authService.resendVerification("test@example.com"));
            verify(eventPublisher, never()).publish(any());
        }
    }

    // ==================== forgotPassword ====================

    @Nested
    @DisplayName("Forgot password")
    class ForgotPasswordTests {

        @Test
        @DisplayName("Forgot password normalizes email")
        void forgotPassword_normalizesEmail() {
            User user = createUser(USER_ID, "TEST@EXAMPLE.COM", "hashed", null, 0);
            when(userRepository.findByEmailIgnoreCase("test@example.com"))
                    .thenReturn(Optional.of(user));

            ForgotPasswordRequest req = new ForgotPasswordRequest("  TEST@EXAMPLE.COM  ");
            ApiResponse<Void> result = authService.forgotPassword(req);

            assertTrue(result.success());
            verify(emailCodeService).issue(USER_ID, EmailCodePurpose.RESET_PASSWORD);
            ArgumentCaptor<AccountService.AuthEvent> ev = ArgumentCaptor.forClass(AccountService.AuthEvent.class);
            verify(eventPublisher).publish(ev.capture());
            assertEquals("PASSWORD_RESET_CODE", ev.getValue().eventType());
        }

        @Test
        @DisplayName("Unknown e-mail -> same 200 answer, no code")
        void forgotPassword_unknownEmail_success() {
            when(userRepository.findByEmailIgnoreCase("nobody@example.com")).thenReturn(Optional.empty());

            ApiResponse<Void> result = authService.forgotPassword(new ForgotPasswordRequest("nobody@example.com"));

            assertTrue(result.success());
            verifyNoInteractions(emailCodeService);
        }
    }

    @Test
    void login_deletedUser_sameErrorAsWrongCredentials() {
        User user = createUser(USER_ID, "x@example.com", "hashed", null, 0);
        user.setDeletedAt(LocalDateTime.now());
        when(userRepository.findByEmailIgnoreCase("x@example.com")).thenReturn(Optional.of(user));
        ApiResponse<AuthResponse> resp = authService.login(new LoginRequest("x@example.com", "pw"));
        assertFalse(resp.success());
        assertEquals("E-posta veya şifre hatalı", resp.message());
        verifyNoInteractions(refreshTokenService);
    }

    @Test
    void refreshToken_deletedUser_rejected() {
        User user = createUser(USER_ID, "x@example.com", "hashed", null, 0);
        user.setDeletedAt(LocalDateTime.now());
        when(refreshTokenService.rotate("rt")).thenReturn(new RotationResult(USER_ID, "new"));
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        ApiResponse<AuthResponse> resp = authService.refreshToken("rt");
        assertFalse(resp.success());
        verify(jwtUtil, never()).generateToken(any(), any(), any());
    }

    @Test
    void login_unverified_correctPassword_emailNotVerified() {
        User user = createUser(USER_ID, "x@example.com", "hashed", null, 0);
        user.setEmailVerified(false);
        when(userRepository.findByEmailIgnoreCase("x@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("pw", "hashed")).thenReturn(true);
        ApiResponse<AuthResponse> resp = authService.login(new LoginRequest("x@example.com", "pw"));
        assertFalse(resp.success());
        assertEquals(AuthService.EMAIL_NOT_VERIFIED_CODE, resp.code());
        assertEquals(AuthService.EMAIL_NOT_VERIFIED_MESSAGE, resp.message());
        verify(jwtUtil, never()).generateToken(any(), any(), any());
        verifyNoInteractions(refreshTokenService);
    }

    @Test
    void login_unverified_wrongPassword_genericError() {
        User user = createUser(USER_ID, "x@example.com", "hashed", null, 0);
        user.setEmailVerified(false);
        when(userRepository.findByEmailIgnoreCase("x@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("bad", "hashed")).thenReturn(false);
        ApiResponse<AuthResponse> resp = authService.login(new LoginRequest("x@example.com", "bad"));
        assertFalse(resp.success());
        assertEquals("E-posta veya şifre hatalı", resp.message());
        assertNull(resp.code());
    }

    @Test
    void login_verified_ok() {
        User user = createUser(USER_ID, "x@example.com", "hashed", null, 0);
        when(userRepository.findByEmailIgnoreCase("x@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("pw", "hashed")).thenReturn(true);
        ApiResponse<AuthResponse> resp = authService.login(new LoginRequest("x@example.com", "pw"));
        assertTrue(resp.success());
        assertEquals("fake.jwt.token", resp.data().token());
    }

    @Test
    void refreshToken_unverified_refusedAndRevoked() {
        User user = createUser(USER_ID, "x@example.com", "hashed", null, 0);
        user.setEmailVerified(false);
        when(refreshTokenService.rotate("rt")).thenReturn(new RotationResult(USER_ID, "new"));
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        ApiResponse<AuthResponse> resp = authService.refreshToken("rt");
        assertFalse(resp.success());
        assertEquals(AuthService.EMAIL_NOT_VERIFIED_CODE, resp.code());
        verify(refreshTokenService).revokeAll(USER_ID);
        verify(jwtUtil, never()).generateToken(any(), any(), any());
    }

    // ==================== Helpers ====================

    private User createUser(UUID id, String email, String password, LocalDateTime lockedUntil, int failedAttempts) {
        User user = new User();
        user.setId(id);
        user.setEmail(email);
        user.setPassword(password);
        user.setLockedUntil(lockedUntil);
        user.setFailedLoginAttempts(failedAttempts);
        user.setEmailVerified(true);
        return user;
    }

    private User createLockedUser(LocalDateTime lockedUntil, int failedAttempts) {
        User user = new User();
        user.setId(USER_ID);
        user.setEmail("test@example.com");
        user.setPassword("hashed");
        user.setLockedUntil(lockedUntil);
        user.setFailedLoginAttempts(failedAttempts);
        user.setEmailVerified(true);
        return user;
    }
}
