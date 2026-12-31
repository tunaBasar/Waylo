package com.waylo.authservice.service;

import com.waylo.authservice.config.JwtUtil;
import com.waylo.authservice.domain.User;
import com.waylo.authservice.domain.UserLanguage;
import com.waylo.authservice.domain.UserRole;
import com.waylo.authservice.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/** DECISIONS-3112 9.3: the account language. */
class UserLanguageTest {

    @Test
    void normalize() {
        assertEquals("en", UserLanguage.normalize("EN"));
        assertEquals("en", UserLanguage.normalize("en-GB"));
        assertEquals("tr", UserLanguage.normalize(" tr "));
        assertNull(UserLanguage.normalize("de"));
        assertNull(UserLanguage.normalize(""));
        assertNull(UserLanguage.normalize(null));
    }

    private static AccountService service(UserRepository users) {
        return new AccountService(users, mock(PasswordEncoder.class), mock(JwtUtil.class), mock(RefreshTokenService.class),
                mock(AccountEventPublisher.class), mock(com.waylo.authservice.repository.OrganizationMembershipRepository.class),
                mock(com.waylo.authservice.repository.RoleAssignmentRepository.class), mock(EmailCodeService.class));
    }

    @Test
    void updateStoresTheChoiceAndTheProfileShowsIt() {
        UserRepository users = mock(UserRepository.class);
        User u = new User();
        UUID id = UUID.randomUUID();
        u.setId(id);
        u.setEmail("a@example.com");
        u.setFirstName("A");
        u.setLastName("B");
        u.setRole(UserRole.USER);
        when(users.findById(id)).thenReturn(Optional.of(u));
        AccountService s = service(users);

        assertNull(s.getProfile(id).language());
        assertNull(s.languageOf(id));
        assertEquals("en", s.updateLanguage(id, "en").language());
        assertEquals("en", u.getLanguage());
        assertEquals("en", s.languageOf(id));
        assertThrows(ResponseStatusException.class, () -> s.updateLanguage(id, "fr"));
        assertEquals("en", u.getLanguage());

        u.setDeletedAt(LocalDateTime.now());
        assertNull(s.languageOf(id));
        assertNull(s.languageOf(UUID.randomUUID()));
    }
}
