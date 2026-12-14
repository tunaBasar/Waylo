package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.Traveller;
import com.waylo.crmservice.dto.TravellerDtos.TravellerRequest;
import com.waylo.crmservice.exception.ResourceNotFoundException;
import com.waylo.crmservice.exception.TravellerException;
import com.waylo.crmservice.repository.TravellerRepository;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class TravellerServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-14T09:00:00Z");

    private final TravellerRepository repo = mock(TravellerRepository.class);
    private final TravellerService service = new TravellerService(repo, Clock.fixed(NOW, ZoneOffset.UTC));
    private final UUID me = UUID.randomUUID();
    private final UUID other = UUID.randomUUID();

    /** Valid TCKN from nine digits with the official algorithm (same vector generator as package-booking). */
    static String tckn(String nine) {
        int[] d = new int[11];
        for (int i = 0; i < 9; i++) d[i] = nine.charAt(i) - '0';
        d[9] = Math.floorMod((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7]), 10);
        int sum = 0;
        for (int i = 0; i < 10; i++) sum += d[i];
        d[10] = sum % 10;
        StringBuilder sb = new StringBuilder();
        for (int x : d) sb.append(x);
        return sb.toString();
    }

    private static TravellerRequest tcknReq(String first, String last, LocalDate birth, String number) {
        return new TravellerRequest(first, last, "FEMALE", birth, null, "TCKN", number, null, null);
    }

    private TravellerRequest valid() {
        return tcknReq("Ayşe", "Yılmaz", LocalDate.of(1990, 5, 1), tckn("123456789"));
    }

    private static Traveller existing(UUID customer, String first, String last, LocalDate birth) {
        Traveller t = new Traveller(UUID.randomUUID(), customer, NOW);
        t.setFirstName(first);
        t.setLastName(last);
        t.setBirthDate(birth);
        t.setNationality("TR");
        return t;
    }

    private static void assertCode(Runnable r, HttpStatus status, String code, String field) {
        assertThatThrownBy(r::run).isInstanceOfSatisfying(TravellerException.class, e -> {
            assertThat(e.getStatus()).isEqualTo(status);
            assertThat(e.getCode()).isEqualTo(code);
            assertThat(e.getField()).isEqualTo(field);
        });
    }

    // ---- TCKN vectors and mask (same as package-booking PassengerIdentity) --------------------------------------

    @Test
    void tcknChecksumMatchesBookingVectors() {
        String ok = tckn("123456789");
        assertThat(TravellerIdentity.validTckn(ok)).isTrue();
        assertThat(TravellerIdentity.validTckn("10000000146")).isTrue();
        String off = ok.substring(0, 10) + (char) ('0' + (ok.charAt(10) - '0' + 1) % 10);
        assertThat(TravellerIdentity.validTckn(off)).isFalse();
        assertThat(TravellerIdentity.validTckn(tckn("023456789"))).isFalse();
        assertThat(TravellerIdentity.validTckn(ok.substring(1))).isFalse();
        assertThat(TravellerIdentity.validTckn(null)).isFalse();
    }

    @Test
    void maskMatchesBooking() {
        assertThat(TravellerIdentity.mask("TCKN", "10000000146")).isEqualTo("*******0146");
        assertThat(TravellerIdentity.mask("PASSPORT", "AB12345678")).isEqualTo("****5678");
        assertThat(TravellerIdentity.mask(null, null)).isNull();
    }

    // ---- CRUD ----------------------------------------------------------------------------------------------------

    @Test
    void create_savesNormalizedAndReturnsFullNumberAndMask() {
        when(repo.countByCustomerId(me)).thenReturn(0L);
        when(repo.findByCustomerId(me)).thenReturn(List.of());
        when(repo.save(any(Traveller.class))).thenAnswer(i -> i.getArgument(0));
        var res = service.create(me, tcknReq("  Ayşe  Nur ", "Yılmaz", LocalDate.of(1990, 5, 1), "10000000146"));
        assertThat(res.firstName()).isEqualTo("Ayşe Nur");
        assertThat(res.nationality()).isEqualTo("TR");
        assertThat(res.identityNumber()).isEqualTo("10000000146");
        assertThat(res.maskedIdentity()).isEqualTo("*******0146");
        assertThat(res.createdAt()).isEqualTo(NOW);
    }

    @Test
    void create_passportIsNormalized() {
        when(repo.findByCustomerId(me)).thenReturn(List.of());
        when(repo.save(any(Traveller.class))).thenAnswer(i -> i.getArgument(0));
        var res = service.create(me, new TravellerRequest("John", "Smith", "MALE", LocalDate.of(1985, 1, 2), "gb",
                "PASSPORT", "ab 123456", "gb", LocalDate.of(2030, 1, 1)));
        assertThat(res.identityNumber()).isEqualTo("AB123456");
        assertThat(res.passportCountry()).isEqualTo("GB");
        assertThat(res.nationality()).isEqualTo("GB");
        assertThat(res.maskedIdentity()).isEqualTo("****3456");
    }

    @Test
    void list_sortsByLastUseThenName() {
        Traveller a = existing(me, "Zeynep", "Arslan", LocalDate.of(1990, 1, 1));
        Traveller b = existing(me, "Can", "Çelik", LocalDate.of(1991, 1, 1));
        Traveller c = existing(me, "Ali", "Demir", LocalDate.of(1992, 1, 1));
        c.setLastUsedAt(NOW);
        b.setLastUsedAt(NOW.minusSeconds(60));
        when(repo.findByCustomerId(me)).thenReturn(new ArrayList<>(List.of(a, b, c)));
        assertThat(service.list(me)).extracting(r -> r.lastName()).containsExactly("Demir", "Çelik", "Arslan");
    }

    @Test
    void update_ownTravellerAndMarkUsed() {
        Traveller t = existing(me, "Ali", "Demir", LocalDate.of(1992, 1, 1));
        when(repo.findByIdAndCustomerId(t.getId(), me)).thenReturn(Optional.of(t));
        when(repo.findByCustomerId(me)).thenReturn(List.of(t));
        when(repo.save(any(Traveller.class))).thenAnswer(i -> i.getArgument(0));
        var res = service.update(me, t.getId(), tcknReq("Ali", "Demirci", LocalDate.of(1992, 1, 1), tckn("234567891")));
        assertThat(res.lastName()).isEqualTo("Demirci");
        service.markUsed(me, t.getId());
        assertThat(t.getLastUsedAt()).isEqualTo(NOW);
        service.delete(me, t.getId());
        verify(repo).delete(t);
    }

    // ---- owner isolation -----------------------------------------------------------------------------------------

    @Test
    void anotherCustomersTravellerIs404() {
        UUID id = UUID.randomUUID();
        when(repo.findByIdAndCustomerId(id, other)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.update(other, id, valid())).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.delete(other, id)).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.markUsed(other, id)).isInstanceOf(ResourceNotFoundException.class);
        verify(repo, never()).delete(any());
        verify(repo, never()).save(any());
    }

    // ---- limit and duplicate -------------------------------------------------------------------------------------

    @Test
    void create_atLimit_409TravellerLimit() {
        when(repo.countByCustomerId(me)).thenReturn(20L);
        assertThatThrownBy(() -> service.create(me, valid())).isInstanceOfSatisfying(TravellerException.class, e -> {
            assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
            assertThat(e.getCode()).isEqualTo("TRAVELLER_LIMIT");
            assertThat(e.getMessage()).isEqualTo("En fazla 20 yolcu kaydedebilirsiniz.");
        });
        verify(repo, never()).save(any());
    }

    @Test
    void create_sameNameAndBirthDate_409TravellerExists() {
        when(repo.countByCustomerId(me)).thenReturn(1L);
        when(repo.findByCustomerId(me)).thenReturn(List.of(existing(me, "AYŞE", "yılmaz", LocalDate.of(1990, 5, 1))));
        assertThatThrownBy(() -> service.create(me, valid())).isInstanceOfSatisfying(TravellerException.class, e -> {
            assertThat(e.getCode()).isEqualTo("TRAVELLER_EXISTS");
            assertThat(e.getMessage()).isEqualTo("Bu yolcu zaten kayıtlı.");
        });
        verify(repo, never()).save(any());
    }

    @Test
    void update_keepingOwnNameIsNotADuplicate() {
        Traveller t = existing(me, "Ayşe", "Yılmaz", LocalDate.of(1990, 5, 1));
        when(repo.findByIdAndCustomerId(t.getId(), me)).thenReturn(Optional.of(t));
        when(repo.findByCustomerId(me)).thenReturn(List.of(t));
        when(repo.save(any(Traveller.class))).thenAnswer(i -> i.getArgument(0));
        assertThat(service.update(me, t.getId(), valid()).firstName()).isEqualTo("Ayşe");
    }

    @Test
    void duplicateKeyFoldsCaseSpacesAndTurkishLetters() {
        LocalDate d = LocalDate.of(2000, 1, 1);
        assertThat(TravellerService.duplicateKey(" İPEK ", "ışık", d)).isEqualTo(TravellerService.duplicateKey("ipek", "IŞIK", d));
        assertThat(TravellerService.duplicateKey("Ali", "Veli", d)).isNotEqualTo(TravellerService.duplicateKey("Ali", "Veli", d.plusDays(1)));
    }

    // ---- validation (422 TRAVELLER_INVALID with the field, never the number) --------------------------------------

    @Test
    void validationErrorsNameTheField() {
        LocalDate b = LocalDate.of(1990, 5, 1);
        String ok = tckn("123456789");
        String off = ok.substring(0, 10) + (char) ('0' + (ok.charAt(10) - '0' + 1) % 10);
        HttpStatus u = HttpStatus.UNPROCESSABLE_ENTITY;
        assertCode(() -> service.create(me, tcknReq("", "Yılmaz", b, ok)), u, "TRAVELLER_INVALID", "firstName");
        assertCode(() -> service.create(me, tcknReq("Ali3", "Yılmaz", b, ok)), u, "TRAVELLER_INVALID", "firstName");
        assertCode(() -> service.create(me, tcknReq("Ali", "Y".repeat(81), b, ok)), u, "TRAVELLER_INVALID", "lastName");
        assertCode(() -> service.create(me, tcknReq("Ali", "Yılmaz", LocalDate.of(2026, 12, 14), ok)), u, "TRAVELLER_INVALID", "birthDate");
        assertCode(() -> service.create(me, tcknReq("Ali", "Yılmaz", b, off)), u, "TRAVELLER_INVALID", "identityNumber");
        assertCode(() -> service.create(me, new TravellerRequest("Ali", "Yılmaz", "X", b, null, null, null, null, null)),
                u, "TRAVELLER_INVALID", "gender");
        assertCode(() -> service.create(me, new TravellerRequest("Ali", "Yılmaz", null, b, "ZZ", null, null, null, null)),
                u, "TRAVELLER_INVALID", "nationality");
        assertCode(() -> service.create(me, new TravellerRequest("Ali", "Yılmaz", null, b, null, "VISA", "AB12345", null, null)),
                u, "TRAVELLER_INVALID", "identityType");
        assertCode(() -> service.create(me, new TravellerRequest("Ali", "Yılmaz", null, b, null, "PASSPORT", "AB1", "DE",
                LocalDate.of(2030, 1, 1))), u, "TRAVELLER_INVALID", "identityNumber");
        assertCode(() -> service.create(me, new TravellerRequest("Ali", "Yılmaz", null, b, null, "PASSPORT", "A".repeat(31), "DE",
                LocalDate.of(2030, 1, 1))), u, "TRAVELLER_INVALID", "identityNumber");
        assertCode(() -> service.create(me, new TravellerRequest("Ali", "Yılmaz", null, b, null, "PASSPORT", "AB12345", null,
                LocalDate.of(2030, 1, 1))), u, "TRAVELLER_INVALID", "passportCountry");
        assertCode(() -> service.create(me, new TravellerRequest("Ali", "Yılmaz", null, b, null, "PASSPORT", "AB12345", "DE",
                null)), u, "TRAVELLER_INVALID", "passportExpiry");
        verify(repo, never()).save(any());
    }

    @Test
    void errorMessagesNeverContainTheIdentityNumber() {
        String ok = tckn("123456789");
        String off = ok.substring(0, 10) + (char) ('0' + (ok.charAt(10) - '0' + 1) % 10);
        assertThatThrownBy(() -> service.create(me, tcknReq("Ali", "Veli", LocalDate.of(1990, 1, 1), off)))
                .isInstanceOfSatisfying(TravellerException.class, e -> assertThat(e.getMessage()).doesNotContain(off));
    }

    @Test
    void namesAllowLettersSpacesApostropheAndHyphen() {
        when(repo.findByCustomerId(me)).thenReturn(List.of());
        when(repo.save(any(Traveller.class))).thenAnswer(i -> i.getArgument(0));
        var res = service.create(me, new TravellerRequest("Şükrü", "O'Brien-Öztürk", null, null, null,
                null, null, null, null));
        assertThat(res.lastName()).isEqualTo("O'Brien-Öztürk");
        assertThat(res.birthDate()).isNull();
        assertThat(res.identityType()).isNull();
        assertThat(res.maskedIdentity()).isNull();
    }
}
