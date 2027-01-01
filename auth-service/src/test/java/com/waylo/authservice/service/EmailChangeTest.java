package com.waylo.authservice.service;

import com.waylo.authservice.config.JwtUtil;
import com.waylo.authservice.domain.EmailCodePurpose;
import com.waylo.authservice.domain.User;
import com.waylo.authservice.domain.UserRole;
import com.waylo.authservice.repository.OrganizationMembershipRepository;
import com.waylo.authservice.repository.RoleAssignmentRepository;
import com.waylo.authservice.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class EmailChangeTest {

    private final UUID userId = UUID.randomUUID();
    private UserRepository users;
    private PasswordEncoder encoder;
    private RefreshTokenService refreshTokens;
    private AccountEventPublisher publisher;
    private AccountService accountService;
    private AuthService authService;
    private EmailCodeService codes;
    private User user;

    @BeforeEach
    void setUp() {
        users = mock(UserRepository.class);
        encoder = mock(PasswordEncoder.class);
        refreshTokens = mock(RefreshTokenService.class);
        publisher = mock(AccountEventPublisher.class);
        codes = mock(EmailCodeService.class);
        when(codes.issue(userId, EmailCodePurpose.CHANGE_EMAIL)).thenReturn("654321");
        accountService = new AccountService(users, encoder, mock(JwtUtil.class), refreshTokens, publisher,
                mock(OrganizationMembershipRepository.class), mock(RoleAssignmentRepository.class), codes);
        authService = new AuthService(users, encoder, mock(JwtUtil.class), publisher, refreshTokens, codes, new LoginAttempts(5, 15));
        user = new User();
        user.setId(userId);
        user.setEmail("old@waylo.test");
        user.setFirstName("Ada");
        user.setLastName("Lovelace");
        user.setPassword("hash");
        user.setRole(UserRole.USER);
        user.setEmailVerified(true);
        when(users.findById(userId)).thenReturn(Optional.of(user));
        when(encoder.matches("pw", "hash")).thenReturn(true);
    }

    @Test
    void request_storesPendingEmail_sendsCodeToNewAndNoticeToOld_withoutChangingEmail() {
        accountService.requestEmailChange(userId, "  New@Waylo.TEST ", "pw");

        assertThat(user.getEmail()).isEqualTo("old@waylo.test");
        assertThat(user.getPendingEmail()).isEqualTo("new@waylo.test");
        assertThat(user.getVerificationToken()).isNull();
        ArgumentCaptor<AccountService.AuthEvent> cap = ArgumentCaptor.forClass(AccountService.AuthEvent.class);
        verify(publisher, times(2)).publish(cap.capture());
        List<AccountService.AuthEvent> evs = cap.getAllValues();
        assertThat(evs.get(0).eventType()).isEqualTo("EMAIL_CHANGE_CODE");
        assertThat(evs.get(0).email()).isEqualTo("new@waylo.test");
        assertThat(evs.get(0).token()).isEqualTo("654321");
        assertThat(evs.get(1).eventType()).isEqualTo("EMAIL_CHANGE_REQUESTED");
        assertThat(evs.get(1).email()).isEqualTo("old@waylo.test");
        verify(refreshTokens, never()).revokeAll(any());
    }

    @Test
    void confirmWithCode_switchesEmail_revokesSessions_emitsUserUpdated() {
        user.setPendingEmail("new@waylo.test");
        when(codes.verify(userId, EmailCodePurpose.CHANGE_EMAIL, "654321"))
                .thenReturn(new EmailCodeService.Outcome(true, null));

        assertThat(accountService.confirmEmailChange(userId, "654321").success()).isTrue();

        assertThat(user.getEmail()).isEqualTo("new@waylo.test");
        assertThat(user.getPendingEmail()).isNull();
        verify(refreshTokens).revokeAll(userId);
        ArgumentCaptor<AccountService.AuthEvent> cap = ArgumentCaptor.forClass(AccountService.AuthEvent.class);
        verify(publisher, times(2)).publish(cap.capture());
        // D144 3: first the notice to the OLD address (new address in the token), then USER_UPDATED
        assertThat(cap.getAllValues().get(0).eventType()).isEqualTo("EMAIL_CHANGED");
        assertThat(cap.getAllValues().get(0).email()).isEqualTo("old@waylo.test");
        assertThat(cap.getValue().eventType()).isEqualTo("USER_UPDATED");
        assertThat(cap.getValue().email()).isEqualTo("new@waylo.test");
    }

    @Test
    void confirmWithWrongCode_keepsOldEmailAndPending() {
        user.setPendingEmail("new@waylo.test");
        when(codes.verify(userId, EmailCodePurpose.CHANGE_EMAIL, "000000"))
                .thenReturn(new EmailCodeService.Outcome(false, "Kod hatalı. 4 deneme hakkınız kaldı."));

        var res = accountService.confirmEmailChange(userId, "000000");

        assertThat(res.success()).isFalse();
        assertThat(res.message()).isEqualTo("Kod hatalı. 4 deneme hakkınız kaldı.");
        assertThat(user.getEmail()).isEqualTo("old@waylo.test");
        assertThat(user.getPendingEmail()).isEqualTo("new@waylo.test");
        verify(refreshTokens, never()).revokeAll(any());
        verify(publisher, never()).publish(any());
    }

    @Test
    void confirmWithoutPendingChange_isExpired() {
        var res = accountService.confirmEmailChange(userId, "654321");

        assertThat(res.success()).isFalse();
        assertThat(res.message()).isEqualTo(EmailCodeService.EXPIRED_MESSAGE);
        verify(codes, never()).verify(any(), any(), any());
    }

    @Test
    void request_wrongPassword_400() {
        assertThatThrownBy(() -> accountService.requestEmailChange(userId, "new@waylo.test", "bad"))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        verify(publisher, never()).publish(any());
    }

    @Test
    void request_takenEmail_answersLikeAFreeOne_noCode_ownerIsTold_z6() {
        User owner = new User();
        owner.setId(UUID.randomUUID());
        owner.setEmail("taken@waylo.test");
        owner.setFirstName("Ece");
        owner.setLastName("Kaya");
        user.setPendingEmail("earlier@waylo.test");
        when(users.findByEmailIgnoreCase("taken@waylo.test")).thenReturn(Optional.of(owner));

        accountService.requestEmailChange(userId, "Taken@waylo.test", "pw"); // no exception: same answer as a free address

        assertThat(user.getEmail()).isEqualTo("old@waylo.test");
        assertThat(user.getPendingEmail()).isNull();
        assertThat(owner.getEmail()).isEqualTo("taken@waylo.test");
        verify(codes, never()).issue(any(), any());
        ArgumentCaptor<AccountService.AuthEvent> cap = ArgumentCaptor.forClass(AccountService.AuthEvent.class);
        verify(publisher, times(1)).publish(cap.capture());
        assertThat(cap.getValue().eventType()).isEqualTo("EMAIL_CHANGE_ATTEMPT");
        assertThat(cap.getValue().email()).isEqualTo("taken@waylo.test");
        assertThat(cap.getValue().userId()).isEqualTo(owner.getId());
    }

    @Test
    void request_sameEmail_400() {
        assertThatThrownBy(() -> accountService.requestEmailChange(userId, "OLD@waylo.test", "pw"))
                .extracting(e -> ((ResponseStatusException) e).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void legacyLink_confirm_switchesEmail_revokesSessions_emitsUserUpdated() {
        user.setPendingEmail("new@waylo.test");
        user.setVerificationToken("tok");
        user.setVerificationTokenExpiry(LocalDateTime.now().plusHours(1));
        when(users.findByVerificationToken("tok")).thenReturn(Optional.of(user));

        assertThat(authService.verifyEmail("tok").success()).isTrue();

        assertThat(user.getEmail()).isEqualTo("new@waylo.test");
        assertThat(user.getPendingEmail()).isNull();
        assertThat(user.getVerificationToken()).isNull();
        verify(refreshTokens).revokeAll(userId);
        ArgumentCaptor<AccountService.AuthEvent> cap = ArgumentCaptor.forClass(AccountService.AuthEvent.class);
        verify(publisher).publish(cap.capture());
        assertThat(cap.getValue().eventType()).isEqualTo("USER_UPDATED");
        assertThat(cap.getValue().email()).isEqualTo("new@waylo.test");
        assertThat(cap.getValue().name()).isEqualTo("Ada Lovelace");
    }

    @Test
    void confirm_emailTakenMeanwhile_failsAndKeepsOldEmail() {
        user.setPendingEmail("new@waylo.test");
        user.setVerificationToken("tok");
        user.setVerificationTokenExpiry(LocalDateTime.now().plusHours(1));
        when(users.findByVerificationToken("tok")).thenReturn(Optional.of(user));
        when(users.existsByEmailIgnoreCase("new@waylo.test")).thenReturn(true);

        assertThat(authService.verifyEmail("tok").success()).isFalse();
        assertThat(user.getEmail()).isEqualTo("old@waylo.test");
        assertThat(user.getPendingEmail()).isNull();
        verify(refreshTokens, never()).revokeAll(any());
        verify(publisher, never()).publish(any());
    }

    @Test
    void registrationVerification_stillSendsWelcome() {
        user.setEmailVerified(false);
        user.setVerificationToken("tok");
        user.setVerificationTokenExpiry(LocalDateTime.now().plusHours(1));
        when(users.findByVerificationToken("tok")).thenReturn(Optional.of(user));
        ReflectionTestUtils.setField(authService, "verificationExpirationHours", 24);

        assertThat(authService.verifyEmail("tok").success()).isTrue();
        assertThat(user.isEmailVerified()).isTrue();
        ArgumentCaptor<AccountService.AuthEvent> cap = ArgumentCaptor.forClass(AccountService.AuthEvent.class);
        verify(publisher).publish(cap.capture());
        assertThat(cap.getValue().eventType()).isEqualTo("WELCOME");
        verify(refreshTokens, never()).revokeAll(any());
    }
}
