package com.waylo.authservice.service;

import com.waylo.authservice.config.JwtUtil;
import com.waylo.authservice.domain.EmailCodePurpose;
import com.waylo.authservice.domain.User;
import com.waylo.authservice.dto.ApiResponse;
import com.waylo.authservice.dto.AuthResponse;
import com.waylo.authservice.dto.ChangePasswordRequest;
import com.waylo.authservice.dto.UpdateProfileRequest;
import com.waylo.authservice.dto.UserProfileResponse;
import com.waylo.authservice.repository.UserRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.Locale;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import java.time.LocalDateTime;
import com.waylo.authservice.domain.UserRole;
import com.waylo.authservice.domain.OrganizationStatus;
import com.waylo.authservice.domain.MembershipStatus;
import com.waylo.authservice.domain.OrganizationMembership;
import com.waylo.authservice.repository.OrganizationMembershipRepository;
import com.waylo.authservice.repository.RoleAssignmentRepository;

import static org.springframework.http.HttpStatus.*;

@Service
public class AccountService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtUtil jwtUtil;
    private final RefreshTokenService refreshTokenService;
    private final AccountEventPublisher eventPublisher;
    private final OrganizationMembershipRepository membershipRepository;
    private final RoleAssignmentRepository roleAssignmentRepository;
    private final EmailCodeService emailCodeService;

    public AccountService(UserRepository userRepository, PasswordEncoder passwordEncoder,
                          JwtUtil jwtUtil, RefreshTokenService refreshTokenService, AccountEventPublisher eventPublisher,
                          OrganizationMembershipRepository membershipRepository, RoleAssignmentRepository roleAssignmentRepository,
                          EmailCodeService emailCodeService) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtUtil = jwtUtil;
        this.refreshTokenService = refreshTokenService;
        this.eventPublisher = eventPublisher;
        this.membershipRepository = membershipRepository;
        this.roleAssignmentRepository = roleAssignmentRepository;
        this.emailCodeService = emailCodeService;
    }

    @Transactional(readOnly = true)
    public UserProfileResponse getProfile(UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "Kullanıcı bulunamadı"));
        if (user.getDeletedAt() != null) throw new ResponseStatusException(UNAUTHORIZED, "Kimlik doğrulanamadı");
        return UserProfileResponse.from(user);
    }

    @Transactional
    public UserProfileResponse updateProfile(UUID userId, UpdateProfileRequest req) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "Kullanıcı bulunamadı"));
        if (user.getDeletedAt() != null) throw new ResponseStatusException(UNAUTHORIZED, "Kimlik doğrulanamadı");
        boolean changed = !req.firstName().trim().equals(user.getFirstName()) || !req.lastName().trim().equals(user.getLastName());
        user.setFirstName(req.firstName().trim());
        user.setLastName(req.lastName().trim());
        userRepository.save(user);
        // auth-service has no phone field; email changes go through requestEmailChange + the verification link.
        if (changed) eventPublisher.publish(new AuthEvent("USER_UPDATED", user.getId(), user.getEmail(), user.getFullName(), null));
        return UserProfileResponse.from(user);
    }

    @Transactional
    public void deleteAccount(UUID userId, String password) {
        User user = userRepository.findById(userId).orElseThrow(() -> new ResponseStatusException(UNAUTHORIZED, "Kimlik doğrulanamadı"));
        if (user.getDeletedAt() != null)
            throw new ResponseStatusException(UNAUTHORIZED, "Kimlik doğrulanamadı");
        // Wrong password is a form error, not an expired session: 400 like POST /api/me/password,
        // so the client does not treat it as a logout-worthy 401.
        if (!passwordEncoder.matches(password, user.getPassword()))
            throw new ResponseStatusException(BAD_REQUEST, "Mevcut şifre hatalı");
        {
            for (OrganizationMembership membership : membershipRepository.findByUserId(userId)) {
                if (membership.getStatus() == MembershipStatus.ACTIVE
                        && (membership.getOrganization().getStatus() == OrganizationStatus.ACTIVE || membership.getOrganization().getStatus() == OrganizationStatus.PENDING)
                        && roleAssignmentRepository.findByMembershipId(membership.getId()).stream()
                                .anyMatch(a -> a.getRole() == com.waylo.authservice.domain.Role.ORGANIZATION_OWNER)
                        && roleAssignmentRepository.countActiveOrganizationOwners(membership.getOrganization().getId()) <= 1) {
                    throw new ResponseStatusException(UNPROCESSABLE_ENTITY, "SOLE_OWNER: İşletmenizin başka aktif sahibi yok. Hesabınızı kapatmadan önce İşletme > Ekip sayfasında başka bir çalışanı sahip yapın.");
                }
            }
        }
        // D144 3: "Hesabınız kapatıldı" goes to the address the account had (queued before it is anonymised)
        eventPublisher.publish(new AuthEvent("ACCOUNT_CLOSED", userId, user.getEmail(), user.getFullName(), null, user.getLanguage()));
        user.setEmail("deleted+" + userId + "@deleted.invalid");
        user.setFirstName("Silinmiş"); user.setLastName("Kullanıcı");
        user.setPassword(passwordEncoder.encode(UUID.randomUUID().toString()));
        user.setVerificationToken(null); user.setVerificationTokenExpiry(null); user.setResetToken(null); user.setResetTokenExpiry(null);
        user.setEmailVerified(false);
        user.setRole(UserRole.USER); user.setDeletedAt(LocalDateTime.now());
        membershipRepository.findByUserId(userId).forEach(m -> m.setStatus(MembershipStatus.REVOKED));
        userRepository.save(user); refreshTokenService.revokeAll(userId);
        eventPublisher.publish(new AuthEvent("USER_DELETED", userId, null, null, null));
    }

    /**
     * Starts an email change (D72): the new address gets a 6-digit CHANGE_EMAIL code, the old address gets an
     * EMAIL_CHANGE_REQUESTED notice. Nothing changes until the code is confirmed (confirmEmailChange), so the old
     * email keeps working meanwhile.
     */
    @Transactional
    public void requestEmailChange(UUID userId, String newEmailRaw, String currentPassword) {
        User user = userRepository.findById(userId).orElseThrow(() -> new ResponseStatusException(UNAUTHORIZED, "Kimlik doğrulanamadı"));
        if (user.getDeletedAt() != null) throw new ResponseStatusException(UNAUTHORIZED, "Kimlik doğrulanamadı");
        if (!passwordEncoder.matches(currentPassword, user.getPassword()))
            throw new ResponseStatusException(BAD_REQUEST, "Mevcut şifre hatalı");
        if (!user.isEmailVerified()) throw new ResponseStatusException(FORBIDDEN, AuthService.EMAIL_NOT_VERIFIED_MESSAGE);
        String newEmail = newEmailRaw.trim().toLowerCase(Locale.ROOT);
        if (newEmail.equals(user.getEmail()))
            throw new ResponseStatusException(BAD_REQUEST, "Yeni e-posta mevcut adresinizden farklı olmalı");
        // z6: a taken address gets the same answer as a free one (no account is revealed); no code goes out, its owner
        // is told that someone tried, and nothing changes on either account
        java.util.Optional<User> holder = userRepository.findByEmailIgnoreCase(newEmail);
        if (holder.isPresent()) {
            user.setPendingEmail(null); // an earlier pending change must not be confirmed by the code boxes now shown
            userRepository.save(user);
            User owner = holder.get();
            if (owner.getDeletedAt() == null) {
                eventPublisher.publish(new AuthEvent("EMAIL_CHANGE_ATTEMPT", owner.getId(), owner.getEmail(), owner.getFullName(), null, owner.getLanguage()));
            }
            return;
        }
        user.setPendingEmail(newEmail);
        userRepository.save(user);
        String code = emailCodeService.issue(userId, EmailCodePurpose.CHANGE_EMAIL);
        eventPublisher.publish(new AuthEvent("EMAIL_CHANGE_CODE", userId, newEmail, user.getFullName(), code, user.getLanguage()));
        eventPublisher.publish(new AuthEvent("EMAIL_CHANGE_REQUESTED", userId, user.getEmail(), user.getFullName(), null, user.getLanguage()));
    }

    /**
     * D72: confirms the pending e-mail change with the code sent to the new address. Switches the email, revokes every
     * refresh token so all sessions log in again with the new address, and emits USER_UPDATED. Errors are returned (not
     * thrown) so a wrong attempt is committed.
     */
    @Transactional
    public ApiResponse<Void> confirmEmailChange(UUID userId, String code) {
        User user = userRepository.findById(userId).orElseThrow(() -> new ResponseStatusException(UNAUTHORIZED, "Kimlik doğrulanamadı"));
        if (user.getDeletedAt() != null) throw new ResponseStatusException(UNAUTHORIZED, "Kimlik doğrulanamadı");
        String newEmail = user.getPendingEmail();
        if (newEmail == null) {
            return ApiResponse.error(EmailCodeService.EXPIRED_MESSAGE, AuthService.CODE_INVALID);
        }
        EmailCodeService.Outcome outcome = emailCodeService.verify(userId, EmailCodePurpose.CHANGE_EMAIL, code);
        if (!outcome.valid()) {
            return ApiResponse.error(outcome.message(), AuthService.CODE_INVALID);
        }
        user.setPendingEmail(null);
        if (userRepository.existsByEmailIgnoreCase(newEmail)) {
            userRepository.save(user);
            return ApiResponse.error("Bu e-posta adresi zaten kullanılıyor");
        }
        String oldEmail = user.getEmail();
        user.setEmail(newEmail);
        user.setEmailVerified(true);
        userRepository.save(user);
        refreshTokenService.revokeAll(userId);
        // D144 3: "E-posta adresiniz değiştirildi" to the OLD address (the owner learns it even when someone else did it)
        eventPublisher.publish(new AuthEvent("EMAIL_CHANGED", userId, oldEmail, user.getFullName(), newEmail, user.getLanguage()));
        eventPublisher.publish(new AuthEvent("USER_UPDATED", userId, newEmail, user.getFullName(), null));
        return ApiResponse.success("E-posta adresiniz güncellendi. Lütfen yeni adresinizle giriş yapın.");
    }

    /** language: the account's choice ("tr", "en") or null, so the auth mails go out in that language. */
    public record AuthEvent(String eventType, UUID userId, String email, String name, String token, String language) {
        public AuthEvent(String eventType, UUID userId, String email, String name, String token) {
            this(eventType, userId, email, name, token, null);
        }
    }

    /** DECISIONS-3112 9.3: the account's own language choice. Never cleared, only changed. */
    @Transactional
    public UserProfileResponse updateLanguage(UUID userId, String language) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "Kullanıcı bulunamadı"));
        if (user.getDeletedAt() != null) throw new ResponseStatusException(UNAUTHORIZED, "Kimlik doğrulanamadı");
        String lang = com.waylo.authservice.domain.UserLanguage.normalize(language);
        if (lang == null) throw new ResponseStatusException(BAD_REQUEST, "Dil tr veya en olmalı");
        user.setLanguage(lang);
        userRepository.save(user);
        return UserProfileResponse.from(user);
    }

    /** Internal lookup for notification-service: "tr", "en" or null (never chosen, unknown or deleted user). */
    @Transactional(readOnly = true)
    public String languageOf(UUID userId) {
        return userRepository.findById(userId).filter(u -> u.getDeletedAt() == null).map(User::getLanguage).orElse(null);
    }

    @Transactional
    public AuthResponse changePassword(UUID userId, ChangePasswordRequest req) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "Kullanıcı bulunamadı"));

        if (!passwordEncoder.matches(req.currentPassword(), user.getPassword())) {
            throw new ResponseStatusException(BAD_REQUEST, "Mevcut şifre hatalı");
        }

        if (passwordEncoder.matches(req.newPassword(), user.getPassword())) {
            throw new ResponseStatusException(BAD_REQUEST, "Yeni şifre mevcut şifreden farklı olmalı");
        }

        user.setPassword(passwordEncoder.encode(req.newPassword()));
        userRepository.save(user);

        // Revoke all sessions
        refreshTokenService.revokeAll(userId);
        // D144 3: "Şifreniz değiştirildi" with what to do when it was not you
        eventPublisher.publish(new AuthEvent("PASSWORD_CHANGED", userId, user.getEmail(), user.getFullName(), null, user.getLanguage()));

        if (!user.isEmailVerified()) {
            throw new ResponseStatusException(FORBIDDEN, AuthService.EMAIL_NOT_VERIFIED_MESSAGE);
        }

        // Issue fresh tokens
        String token = jwtUtil.generateToken(user.getId(), user.getEmail(), user.getRole().name());
        // The client's remember-me choice is not known here (all families were just revoked): keep the long lifetime.
        String refreshToken = refreshTokenService.issue(user.getId(), null, true);

        return new AuthResponse(
                token, refreshToken, user.getId(), user.getEmail(),
                user.getFirstName(), user.getLastName(),
                user.getRole().name(), user.isEmailVerified()
        );
    }
}
