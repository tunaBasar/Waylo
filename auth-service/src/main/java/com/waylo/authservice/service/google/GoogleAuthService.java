package com.waylo.authservice.service.google;

import com.waylo.authservice.config.JwtUtil;
import com.waylo.authservice.domain.User;
import com.waylo.authservice.domain.UserIdentity;
import com.waylo.authservice.domain.UserRole;
import com.waylo.authservice.dto.ApiResponse;
import com.waylo.authservice.dto.AuthResponse;
import com.waylo.authservice.repository.UserIdentityRepository;
import com.waylo.authservice.repository.UserRepository;
import com.waylo.authservice.service.AccountEventPublisher;
import com.waylo.authservice.service.AccountService;
import com.waylo.authservice.service.AuthService;
import com.waylo.authservice.service.RefreshTokenService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * "Google ile devam et" (GOOGLE-SIGNIN-CONTRACT.md section 1, trust rules 1.5). Customers (role USER) only. A linked subject
 * signs its user in. Otherwise a user with the same e-mail gets the subject linked automatically only when Google is
 * authoritative for that address (gmail.com, or Workspace hd equal to the domain); an unverified account that is linked
 * this way loses its password and all refresh tokens (pre-account-takeover defence). Without a matching user a verified
 * password-less USER account is created, again only for an authoritative address. Signed in, a user can link any Google
 * account ("Google hesabını bağla"). Deleted and locked accounts are refused like a password login.
 */
@Service
public class GoogleAuthService {

    public static final String FAILED_MESSAGE = "Google ile giriş yapılamadı. Lütfen tekrar deneyin.";
    public static final String PASSWORD_REQUIRED_CODE = "PASSWORD_REQUIRED";
    public static final String PASSWORD_REQUIRED_MESSAGE =
            "Google bağlantısını kaldırmadan önce bir şifre belirleyin (Şifremi unuttum ile).";
    public static final String NOT_FOR_ROLE_CODE = "GOOGLE_NOT_FOR_ROLE";
    public static final String NOT_FOR_ROLE_MESSAGE = "Bu hesap Google ile giriş kullanamaz. Lütfen şifrenizle giriş yapın.";
    public static final String LINK_NEEDS_PASSWORD_CODE = "GOOGLE_LINK_NEEDS_PASSWORD";
    public static final String LINK_NEEDS_PASSWORD_MESSAGE =
            "Bu e-posta ile kayıtlı bir hesabınız var. Şifrenizle giriş yapıp Hesap ayarlarından Google'ı bağlayabilirsiniz.";
    public static final String EMAIL_NOT_TRUSTED_CODE = "GOOGLE_EMAIL_NOT_TRUSTED";
    public static final String EMAIL_NOT_TRUSTED_MESSAGE =
            "Bu Google hesabının e-posta adresi doğrulanamadı. Lütfen e-posta adresinizle kayıt olun.";
    public static final String ALREADY_LINKED_CODE = "GOOGLE_ALREADY_LINKED";
    public static final String ALREADY_LINKED_MESSAGE = "Bu Google hesabı başka bir kullanıcıya bağlı.";
    public static final String USER_HAS_GOOGLE_CODE = "GOOGLE_USER_ALREADY_HAS_LINK";
    public static final String USER_HAS_GOOGLE_MESSAGE = "Hesabınıza zaten başka bir Google hesabı bağlı. Önce mevcut bağlantıyı kaldırın.";

    private static final Logger log = LoggerFactory.getLogger(GoogleAuthService.class);

    private final GoogleTokenVerifier verifier;
    private final UserRepository userRepository;
    private final UserIdentityRepository identityRepository;
    private final JwtUtil jwtUtil;
    private final RefreshTokenService refreshTokenService;
    private final AccountEventPublisher eventPublisher;

    public GoogleAuthService(GoogleTokenVerifier verifier, UserRepository userRepository,
                             UserIdentityRepository identityRepository, JwtUtil jwtUtil,
                             RefreshTokenService refreshTokenService, AccountEventPublisher eventPublisher) {
        this.verifier = verifier;
        this.userRepository = userRepository;
        this.identityRepository = identityRepository;
        this.jwtUtil = jwtUtil;
        this.refreshTokenService = refreshTokenService;
        this.eventPublisher = eventPublisher;
    }

    public boolean enabled() {
        return verifier.enabled();
    }

    @Transactional
    public ApiResponse<AuthResponse> signIn(String idToken, boolean rememberMe) {
        GoogleTokenVerifier.GoogleIdentity g;
        try {
            g = verifier.verify(idToken);
        } catch (GoogleTokenException e) {
            log.warn("Google sign-in refused: {}", e.getMessage());
            return ApiResponse.error(FAILED_MESSAGE);
        }

        User user;
        var linked = identityRepository.findByProviderAndSubject(UserIdentity.GOOGLE, g.subject());
        if (linked.isPresent()) {
            user = userRepository.findById(linked.get().getUserId()).orElse(null);
            if (user == null) return ApiResponse.error(FAILED_MESSAGE);
            if (user.getRole() != UserRole.USER) return notForRole();
        } else {
            user = userRepository.findByEmailIgnoreCase(g.email()).orElse(null);
            if (user != null) {
                if (user.getRole() != UserRole.USER) return notForRole();
                if (refused(user)) return refusal(user);
                if (!g.authoritative()) {
                    // the address was verified once when the Google account was made and may have changed hands
                    return ApiResponse.error(LINK_NEEDS_PASSWORD_MESSAGE, LINK_NEEDS_PASSWORD_CODE);
                }
                if (!user.isEmailVerified()) {
                    // whoever set this password never proved the mailbox: it goes, and so does every session
                    user.setEmailVerified(true);
                    user.setVerificationToken(null);
                    user.setVerificationTokenExpiry(null);
                    user.setPassword(null);
                    userRepository.save(user);
                    refreshTokenService.revokeAll(user.getId());
                    publish("WELCOME", user);
                }
                identityRepository.save(new UserIdentity(user.getId(), UserIdentity.GOOGLE, g.subject(), g.email()));
                log.info("Google identity linked to existing user {}", user.getId());
            } else {
                if (!g.authoritative()) return ApiResponse.error(EMAIL_NOT_TRUSTED_MESSAGE, EMAIL_NOT_TRUSTED_CODE);
                user = createUser(g);
                identityRepository.save(new UserIdentity(user.getId(), UserIdentity.GOOGLE, g.subject(), g.email()));
                publish("WELCOME", user);
                log.info("User created through Google sign-in: {}", user.getId());
            }
        }
        if (refused(user)) return refusal(user);

        String token = jwtUtil.generateToken(user.getId(), user.getEmail(), user.getRole().name());
        String refresh = refreshTokenService.issue(user.getId(), null, rememberMe);
        return ApiResponse.success("Giriş başarılı", new AuthResponse(token, refresh, user.getId(), user.getEmail(),
                user.getFirstName(), user.getLastName(), user.getRole().name(), user.isEmailVerified()));
    }

    /** Signed in: links the verified Google subject to the current customer, whatever the Google e-mail is. */
    @Transactional
    public ApiResponse<Void> link(UUID userId, String idToken) {
        GoogleTokenVerifier.GoogleIdentity g;
        try {
            g = verifier.verify(idToken);
        } catch (GoogleTokenException e) {
            log.warn("Google link refused: {}", e.getMessage());
            return ApiResponse.error(FAILED_MESSAGE);
        }
        User user = userRepository.findById(userId).orElse(null);
        if (user == null || user.getDeletedAt() != null) return ApiResponse.error("Kullanıcı bulunamadı");
        if (user.getRole() != UserRole.USER) return ApiResponse.error(NOT_FOR_ROLE_MESSAGE, NOT_FOR_ROLE_CODE);
        var bySubject = identityRepository.findByProviderAndSubject(UserIdentity.GOOGLE, g.subject());
        if (bySubject.isPresent()) {
            if (bySubject.get().getUserId().equals(userId)) return ApiResponse.success("Google hesabı zaten bağlı");
            return ApiResponse.error(ALREADY_LINKED_MESSAGE, ALREADY_LINKED_CODE);
        }
        if (identityRepository.findByUserIdAndProvider(userId, UserIdentity.GOOGLE).isPresent()) {
            return ApiResponse.error(USER_HAS_GOOGLE_MESSAGE, USER_HAS_GOOGLE_CODE);
        }
        identityRepository.save(new UserIdentity(userId, UserIdentity.GOOGLE, g.subject(), g.email()));
        log.info("Google identity linked to signed-in user {}", userId);
        return ApiResponse.success("Google hesabı bağlandı");
    }

    /** Unlinking needs a password, otherwise the user would lock themselves out. */
    @Transactional
    public ApiResponse<Void> unlink(UUID userId) {
        User user = userRepository.findById(userId).orElse(null);
        if (user == null || user.getDeletedAt() != null) return ApiResponse.error("Kullanıcı bulunamadı");
        if (user.getPassword() == null || user.getPassword().isBlank()) {
            return ApiResponse.error(PASSWORD_REQUIRED_MESSAGE, PASSWORD_REQUIRED_CODE);
        }
        identityRepository.deleteByUserIdAndProvider(userId, UserIdentity.GOOGLE);
        return ApiResponse.success("Google bağlantısı kaldırıldı");
    }

    public record Status(boolean enabled, boolean linked, boolean hasPassword) {}

    public Status status(UUID userId) {
        User user = userRepository.findById(userId).orElse(null);
        boolean linked = identityRepository.findByUserIdAndProvider(userId, UserIdentity.GOOGLE).isPresent();
        boolean hasPassword = user != null && user.getPassword() != null && !user.getPassword().isBlank();
        return new Status(verifier.enabled(), linked, hasPassword);
    }

    private static <T> ApiResponse<T> notForRole() {
        return ApiResponse.error(NOT_FOR_ROLE_MESSAGE, NOT_FOR_ROLE_CODE);
    }

    private static boolean refused(User user) {
        return user.getDeletedAt() != null
                || (user.getLockedUntil() != null && user.getLockedUntil().isAfter(LocalDateTime.now()));
    }

    private static ApiResponse<AuthResponse> refusal(User user) {
        // same answers as a password login: locked -> lock message (429), deleted -> generic failure
        return user.getDeletedAt() == null ? ApiResponse.error(AuthService.LOCKED_MESSAGE) : ApiResponse.error(FAILED_MESSAGE);
    }

    private User createUser(GoogleTokenVerifier.GoogleIdentity g) {
        String[] names = names(g);
        User user = new User();
        user.setFirstName(names[0]);
        user.setLastName(names[1]);
        user.setEmail(g.email());
        user.setPassword(null);
        user.setRole(UserRole.USER);
        user.setEmailVerified(true);
        return userRepository.save(user);
    }

    /** First and last name from the token; a missing part falls back to the full name, then to the e-mail local part. */
    static String[] names(GoogleTokenVerifier.GoogleIdentity g) {
        String first = clean(g.givenName());
        String last = clean(g.familyName());
        String full = clean(g.fullName());
        if (first.isEmpty() && !full.isEmpty()) {
            int i = full.lastIndexOf(' ');
            first = i > 0 ? full.substring(0, i).trim() : full;
            if (last.isEmpty() && i > 0) last = full.substring(i + 1).trim();
        }
        if (first.isEmpty()) first = g.email().substring(0, g.email().indexOf('@'));
        if (last.isEmpty()) last = "-";
        return new String[]{cut(first), cut(last)};
    }

    private static String clean(String s) {
        return s == null ? "" : s.replaceAll("\\s+", " ").trim();
    }

    private static String cut(String s) {
        return s.length() > 100 ? s.substring(0, 100) : s;
    }

    private void publish(String type, User user) {
        eventPublisher.publish(new AccountService.AuthEvent(type, user.getId(), user.getEmail(), user.getFullName(), null, user.getLanguage()));
    }
}
