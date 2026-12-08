package com.waylo.authservice.service.google;

import com.waylo.authservice.config.JwtUtil;
import com.waylo.authservice.domain.User;
import com.waylo.authservice.domain.UserIdentity;
import com.waylo.authservice.domain.UserRole;
import com.waylo.authservice.repository.UserIdentityRepository;
import com.waylo.authservice.repository.UserRepository;
import com.waylo.authservice.service.AccountEventPublisher;
import com.waylo.authservice.service.AuthService;
import com.waylo.authservice.service.RefreshTokenService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** GOOGLE-SIGNIN-CONTRACT.md 1.2 and 1.4: linking, creation, refusal of disabled users, unlink rule. */
class GoogleAuthServiceTest {

    private GoogleTokenVerifier verifier;
    private UserRepository users;
    private UserIdentityRepository identities;
    private JwtUtil jwt;
    private RefreshTokenService refresh;
    private AccountEventPublisher events;
    private GoogleAuthService service;

    private static final GoogleTokenVerifier.GoogleIdentity G =
            new GoogleTokenVerifier.GoogleIdentity("sub-1", "ece@example.com", "Ece", "Kaya", "Ece Kaya");
    private static final GoogleTokenVerifier.GoogleIdentity GMAIL =
            new GoogleTokenVerifier.GoogleIdentity("sub-1", "ece@gmail.com", "Ece", "Kaya", "Ece Kaya", null);
    private static final GoogleTokenVerifier.GoogleIdentity GOOGLEMAIL =
            new GoogleTokenVerifier.GoogleIdentity("sub-1", "ece@googlemail.com", "Ece", "Kaya", "Ece Kaya", null);
    private static final GoogleTokenVerifier.GoogleIdentity WORKSPACE =
            new GoogleTokenVerifier.GoogleIdentity("sub-1", "ece@example.com", "Ece", "Kaya", "Ece Kaya", "example.com");
    private static final GoogleTokenVerifier.GoogleIdentity OTHER_HD =
            new GoogleTokenVerifier.GoogleIdentity("sub-1", "ece@example.com", "Ece", "Kaya", "Ece Kaya", "another.org");

    @BeforeEach
    void setUp() {
        verifier = mock(GoogleTokenVerifier.class);
        users = mock(UserRepository.class);
        identities = mock(UserIdentityRepository.class);
        jwt = mock(JwtUtil.class);
        refresh = mock(RefreshTokenService.class);
        events = mock(AccountEventPublisher.class);
        service = new GoogleAuthService(verifier, users, identities, jwt, refresh, events);
        when(verifier.enabled()).thenReturn(true);
        when(verifier.verify("tok")).thenReturn(G);
        when(jwt.generateToken(any(), any(), any())).thenReturn("access");
        when(refresh.issue(any(), any(), anyBoolean())).thenReturn("refresh");
        when(users.save(any(User.class))).thenAnswer(i -> {
            User u = i.getArgument(0);
            if (u.getId() == null) u.setId(UUID.randomUUID());
            return u;
        });
        when(identities.findByProviderAndSubject(any(), any())).thenReturn(Optional.empty());
        when(users.findByEmailIgnoreCase(any())).thenReturn(Optional.empty());
    }

    private static User existing(boolean verified) {
        User u = new User();
        u.setId(UUID.randomUUID());
        u.setEmail("ece@example.com");
        u.setFirstName("Ece");
        u.setLastName("Kaya");
        u.setPassword("hash");
        u.setEmailVerified(verified);
        return u;
    }

    @Test
    void invalidToken_isRefusedWithTheGenericMessage() {
        when(verifier.verify("bad")).thenThrow(new GoogleTokenException("bad audience"));
        var res = service.signIn("bad", false);
        assertThat(res.success()).isFalse();
        assertThat(res.message()).isEqualTo(GoogleAuthService.FAILED_MESSAGE);
        verify(users, never()).save(any());
    }

    @Test
    void linkedSubject_signsInThatUser_withTheRememberChoice() {
        User u = existing(true);
        when(identities.findByProviderAndSubject("GOOGLE", "sub-1")).thenReturn(Optional.of(new UserIdentity(u.getId(), "GOOGLE", "sub-1", "ece@example.com")));
        when(users.findById(u.getId())).thenReturn(Optional.of(u));
        var res = service.signIn("tok", true);
        assertThat(res.success()).isTrue();
        assertThat(res.data().userId()).isEqualTo(u.getId());
        verify(refresh).issue(u.getId(), null, true);
        verify(identities, never()).save(any());
    }

    @Test
    void unverifiedAccount_authoritativeEmail_isLinkedVerified_withPasswordClearedAndSessionsRevoked() {
        // pre-account-takeover defence (contract 1.5): whoever set that password never proved the mailbox
        when(verifier.verify("tok")).thenReturn(WORKSPACE);
        User u = existing(false);
        when(users.findByEmailIgnoreCase("ece@example.com")).thenReturn(Optional.of(u));
        var res = service.signIn("tok", false);
        assertThat(res.success()).isTrue();
        assertThat(u.isEmailVerified()).isTrue();
        assertThat(u.getPassword()).isNull();
        ArgumentCaptor<UserIdentity> c = ArgumentCaptor.forClass(UserIdentity.class);
        verify(identities).save(c.capture());
        assertThat(c.getValue().getSubject()).isEqualTo("sub-1");
        assertThat(c.getValue().getUserId()).isEqualTo(u.getId());
        verify(events).publish(any()); // the welcome flow runs once for a newly verified account
        var order = org.mockito.Mockito.inOrder(refresh);
        order.verify(refresh).revokeAll(u.getId());
        order.verify(refresh).issue(u.getId(), null, false);
    }

    @Test
    void verifiedAccount_isLinkedAndSignedIn_forGmailGooglemailAndMatchingHd_keepingItsPassword() {
        for (var g : java.util.List.of(GMAIL, GOOGLEMAIL, WORKSPACE)) {
            when(verifier.verify("tok")).thenReturn(g);
            User u = existing(true);
            u.setEmail(g.email());
            when(users.findByEmailIgnoreCase(g.email())).thenReturn(Optional.of(u));
            var res = service.signIn("tok", false);
            assertThat(res.success()).as(g.email()).isTrue();
            assertThat(u.getPassword()).as(g.email()).isEqualTo("hash");
            verify(refresh, never()).revokeAll(u.getId());
        }
        verify(identities, org.mockito.Mockito.times(3)).save(any(UserIdentity.class));
    }

    @Test
    void notAuthoritative_neverLinksAutomatically_customDomainWithoutHd_andHdOfAnotherDomain() {
        for (var g : java.util.List.of(G, OTHER_HD)) {
            when(verifier.verify("tok")).thenReturn(g);
            for (boolean verified : new boolean[]{true, false}) {
                User u = existing(verified);
                when(users.findByEmailIgnoreCase("ece@example.com")).thenReturn(Optional.of(u));
                var res = service.signIn("tok", false);
                assertThat(res.success()).isFalse();
                assertThat(res.code()).isEqualTo(GoogleAuthService.LINK_NEEDS_PASSWORD_CODE);
                assertThat(res.message()).isEqualTo("Bu e-posta ile kayıtlı bir hesabınız var. Şifrenizle giriş yapıp Hesap ayarlarından Google'ı bağlayabilirsiniz.");
                assertThat(u.getPassword()).isEqualTo("hash");
                assertThat(u.isEmailVerified()).isEqualTo(verified);
            }
        }
        verify(identities, never()).save(any());
        verify(refresh, never()).revokeAll(any());
        verify(jwt, never()).generateToken(any(), any(), any());
    }

    @Test
    void staffRoleIsRefused_viaEmailAndViaLinkedSubject() {
        when(verifier.verify("tok")).thenReturn(WORKSPACE);
        User admin = existing(true);
        admin.setRole(UserRole.ADMIN);
        when(users.findByEmailIgnoreCase("ece@example.com")).thenReturn(Optional.of(admin));
        var byEmail = service.signIn("tok", false);
        assertThat(byEmail.success()).isFalse();
        assertThat(byEmail.code()).isEqualTo(GoogleAuthService.NOT_FOR_ROLE_CODE);
        assertThat(byEmail.message()).isEqualTo("Bu hesap Google ile giriş kullanamaz. Lütfen şifrenizle giriş yapın.");

        when(identities.findByProviderAndSubject("GOOGLE", "sub-1")).thenReturn(Optional.of(new UserIdentity(admin.getId(), "GOOGLE", "sub-1", "x")));
        when(users.findById(admin.getId())).thenReturn(Optional.of(admin));
        var linked = service.signIn("tok", false);
        assertThat(linked.code()).isEqualTo(GoogleAuthService.NOT_FOR_ROLE_CODE);
        verify(identities, never()).save(any());
        verify(jwt, never()).generateToken(any(), any(), any());
    }

    @Test
    void unknownEmail_authoritative_createsAVerifiedPasswordlessUser_andRunsTheWelcomeFlow() {
        when(verifier.verify("tok")).thenReturn(GMAIL);
        var res = service.signIn("tok", false);
        assertThat(res.success()).isTrue();
        ArgumentCaptor<User> c = ArgumentCaptor.forClass(User.class);
        verify(users).save(c.capture());
        User created = c.getValue();
        assertThat(created.getPassword()).isNull();
        assertThat(created.isEmailVerified()).isTrue();
        assertThat(created.getEmail()).isEqualTo("ece@gmail.com");
        assertThat(created.getFirstName()).isEqualTo("Ece");
        assertThat(created.getLastName()).isEqualTo("Kaya");
        assertThat(created.getRole().name()).isEqualTo("USER");
        verify(identities).save(any(UserIdentity.class));
        verify(events).publish(any());
    }

    @Test
    void unknownEmail_notAuthoritative_createsNothing() {
        for (var g : java.util.List.of(G, OTHER_HD)) {
            when(verifier.verify("tok")).thenReturn(g);
            var res = service.signIn("tok", false);
            assertThat(res.success()).isFalse();
            assertThat(res.code()).isEqualTo(GoogleAuthService.EMAIL_NOT_TRUSTED_CODE);
            assertThat(res.message()).isEqualTo("Bu Google hesabının e-posta adresi doğrulanamadı. Lütfen e-posta adresinizle kayıt olun.");
        }
        verify(users, never()).save(any());
        verify(identities, never()).save(any());
        verify(events, never()).publish(any());
    }

    @Test
    void authoritative_followsTheContractRule() {
        assertThat(GMAIL.authoritative()).isTrue();
        assertThat(GOOGLEMAIL.authoritative()).isTrue();
        assertThat(WORKSPACE.authoritative()).isTrue();
        assertThat(new GoogleTokenVerifier.GoogleIdentity("s", "a@example.com", null, null, null, "EXAMPLE.com").authoritative()).isTrue();
        assertThat(G.authoritative()).isFalse();                       // custom domain, no hd
        assertThat(OTHER_HD.authoritative()).isFalse();                // hd of another domain
        assertThat(new GoogleTokenVerifier.GoogleIdentity("s", "a@example.com", null, null, null, " ").authoritative()).isFalse();
        assertThat(new GoogleTokenVerifier.GoogleIdentity("s", "a@gmail.com.evil.com", null, null, null, null).authoritative()).isFalse();
    }

    @Test
    void signedIn_link_attachesTheSubject_whateverTheGoogleEmailIs() {
        User u = existing(true);
        when(users.findById(u.getId())).thenReturn(Optional.of(u));
        var res = service.link(u.getId(), "tok"); // G is a custom-domain address without hd: fine, the user is signed in
        assertThat(res.success()).isTrue();
        ArgumentCaptor<UserIdentity> c = ArgumentCaptor.forClass(UserIdentity.class);
        verify(identities).save(c.capture());
        assertThat(c.getValue().getUserId()).isEqualTo(u.getId());
        assertThat(c.getValue().getSubject()).isEqualTo("sub-1");
        assertThat(u.getPassword()).isEqualTo("hash");
        verify(refresh, never()).revokeAll(any());
    }

    @Test
    void signedIn_link_refusals() {
        User u = existing(true);
        when(users.findById(u.getId())).thenReturn(Optional.of(u));

        // subject linked to another user
        when(identities.findByProviderAndSubject("GOOGLE", "sub-1")).thenReturn(Optional.of(new UserIdentity(UUID.randomUUID(), "GOOGLE", "sub-1", "x")));
        var elsewhere = service.link(u.getId(), "tok");
        assertThat(elsewhere.success()).isFalse();
        assertThat(elsewhere.code()).isEqualTo(GoogleAuthService.ALREADY_LINKED_CODE);

        // the same user again: nothing to do
        when(identities.findByProviderAndSubject("GOOGLE", "sub-1")).thenReturn(Optional.of(new UserIdentity(u.getId(), "GOOGLE", "sub-1", "x")));
        assertThat(service.link(u.getId(), "tok").success()).isTrue();

        // the user already has another Google account
        when(identities.findByProviderAndSubject("GOOGLE", "sub-1")).thenReturn(Optional.empty());
        when(identities.findByUserIdAndProvider(u.getId(), "GOOGLE")).thenReturn(Optional.of(new UserIdentity(u.getId(), "GOOGLE", "other", "x")));
        assertThat(service.link(u.getId(), "tok").code()).isEqualTo(GoogleAuthService.USER_HAS_GOOGLE_CODE);

        // staff role
        User admin = existing(true);
        admin.setRole(UserRole.ADMIN);
        when(users.findById(admin.getId())).thenReturn(Optional.of(admin));
        assertThat(service.link(admin.getId(), "tok").code()).isEqualTo(GoogleAuthService.NOT_FOR_ROLE_CODE);

        // bad token
        when(verifier.verify("bad")).thenThrow(new GoogleTokenException("bad audience"));
        assertThat(service.link(u.getId(), "bad").message()).isEqualTo(GoogleAuthService.FAILED_MESSAGE);
        verify(identities, never()).save(any());
    }

    @Test
    void deletedUser_isRefused_viaLinkedSubjectAndViaEmail() {
        User u = existing(true);
        u.setDeletedAt(LocalDateTime.now().minusDays(1));
        when(users.findByEmailIgnoreCase("ece@example.com")).thenReturn(Optional.of(u));
        assertThat(service.signIn("tok", false).success()).isFalse();

        when(identities.findByProviderAndSubject("GOOGLE", "sub-1")).thenReturn(Optional.of(new UserIdentity(u.getId(), "GOOGLE", "sub-1", "x")));
        when(users.findById(u.getId())).thenReturn(Optional.of(u));
        assertThat(service.signIn("tok", false).success()).isFalse();
        verify(jwt, never()).generateToken(any(), any(), any());
        verify(identities, never()).save(any());
    }

    @Test
    void lockedUser_isRefusedWithTheLockMessage() {
        User u = existing(true);
        u.setLockedUntil(LocalDateTime.now().plusMinutes(10));
        when(users.findByEmailIgnoreCase("ece@example.com")).thenReturn(Optional.of(u));
        var res = service.signIn("tok", false);
        assertThat(res.success()).isFalse();
        assertThat(res.message()).isEqualTo(AuthService.LOCKED_MESSAGE);
        verify(identities, never()).save(any());
    }

    @Test
    void unlink_needsAPassword() {
        User noPassword = existing(true);
        noPassword.setPassword(null);
        when(users.findById(noPassword.getId())).thenReturn(Optional.of(noPassword));
        var refused = service.unlink(noPassword.getId());
        assertThat(refused.success()).isFalse();
        assertThat(refused.code()).isEqualTo(GoogleAuthService.PASSWORD_REQUIRED_CODE);
        verify(identities, never()).deleteByUserIdAndProvider(any(), any());

        User withPassword = existing(true);
        when(users.findById(withPassword.getId())).thenReturn(Optional.of(withPassword));
        assertThat(service.unlink(withPassword.getId()).success()).isTrue();
        verify(identities).deleteByUserIdAndProvider(eq(withPassword.getId()), eq("GOOGLE"));
    }

    @Test
    void namesFallBackToFullNameAndEmail_keepingTurkishLetters() {
        assertThat(GoogleAuthService.names(new GoogleTokenVerifier.GoogleIdentity("s", "a@b.com", null, null, "Şule Öztürk Çelik")))
                .containsExactly("Şule Öztürk", "Çelik");
        assertThat(GoogleAuthService.names(new GoogleTokenVerifier.GoogleIdentity("s", "ayse@b.com", null, null, null)))
                .containsExactly("ayse", "-");
    }
}
