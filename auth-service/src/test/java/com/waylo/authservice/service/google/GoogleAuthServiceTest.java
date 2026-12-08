package com.waylo.authservice.service.google;

import com.waylo.authservice.config.JwtUtil;
import com.waylo.authservice.domain.User;
import com.waylo.authservice.domain.UserIdentity;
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
    void sameEmailUser_getsTheSubjectLinked_caseInsensitive_andBecomesVerified() {
        User u = existing(false);
        when(users.findByEmailIgnoreCase("ece@example.com")).thenReturn(Optional.of(u));
        var res = service.signIn("tok", false);
        assertThat(res.success()).isTrue();
        assertThat(u.isEmailVerified()).isTrue();
        ArgumentCaptor<UserIdentity> c = ArgumentCaptor.forClass(UserIdentity.class);
        verify(identities).save(c.capture());
        assertThat(c.getValue().getSubject()).isEqualTo("sub-1");
        assertThat(c.getValue().getUserId()).isEqualTo(u.getId());
        verify(events).publish(any()); // the welcome flow runs once for a newly verified account
        verify(users, never()).save(org.mockito.ArgumentMatchers.argThat(x -> x != u && x.getPassword() == null));
    }

    @Test
    void unknownEmail_createsAVerifiedPasswordlessUser_andRunsTheWelcomeFlow() {
        var res = service.signIn("tok", false);
        assertThat(res.success()).isTrue();
        ArgumentCaptor<User> c = ArgumentCaptor.forClass(User.class);
        verify(users).save(c.capture());
        User created = c.getValue();
        assertThat(created.getPassword()).isNull();
        assertThat(created.isEmailVerified()).isTrue();
        assertThat(created.getEmail()).isEqualTo("ece@example.com");
        assertThat(created.getFirstName()).isEqualTo("Ece");
        assertThat(created.getLastName()).isEqualTo("Kaya");
        assertThat(created.getRole().name()).isEqualTo("USER");
        verify(identities).save(any(UserIdentity.class));
        verify(events).publish(any());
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
