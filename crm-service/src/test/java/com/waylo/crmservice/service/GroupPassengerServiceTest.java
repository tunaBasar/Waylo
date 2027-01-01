package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.GroupPassenger;
import com.waylo.crmservice.domain.GroupRequest;
import com.waylo.crmservice.dto.GroupDtos;
import com.waylo.crmservice.dto.GroupDtos.PassengerCheck;
import com.waylo.crmservice.dto.GroupDtos.PassengerUpload;
import com.waylo.crmservice.dto.GroupDtos.PassengerView;
import com.waylo.crmservice.exception.GroupRequestException;
import com.waylo.crmservice.repository.GroupPassengerRepository;
import com.waylo.crmservice.repository.GroupRequestRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class GroupPassengerServiceTest {

    private static final LocalDate TODAY = LocalDate.parse("2026-12-31");
    private static final String KEY = Base64.getEncoder().encodeToString(new byte[32]);
    private static final String TCKN = "10000000146";

    private final GroupRequestRepository requests = mock(GroupRequestRepository.class);
    private final GroupPassengerRepository passengers = mock(GroupPassengerRepository.class);
    private final TravellerService travellers = mock(TravellerService.class);
    private final List<GroupPassenger> stored = new ArrayList<>();
    private final UUID customer = UUID.randomUUID();
    private GroupRequest request;

    private GroupPassengerService service(String key, Instant now) {
        return new GroupPassengerService(requests, passengers, new PassengerCrypto(key), travellers,
                GroupClock.fixed(Clock.fixed(now, ZoneOffset.UTC)));
    }

    @BeforeEach
    void setUp() {
        request = new GroupRequest(customer, Instant.now());
        request.describe(GroupRequest.OrganizationKind.COMPANY, "Örnek A.Ş.", "BUS", null, "İzmir", LocalDate.parse("2027-03-01"),
                LocalDate.parse("2027-03-05"), GroupRequest.Flexibility.EXACT, 3, null, 0, null, null, null, null, "Ali", "05321112233", "a@b.co");
        ReflectionTestUtils.setField(request, "status", GroupRequest.Status.ACCEPTED);
        when(requests.findById(request.getId())).thenReturn(Optional.of(request));
        when(passengers.save(any())).thenAnswer(a -> { stored.add(a.getArgument(0)); return a.getArgument(0); });
        when(passengers.findByRequestIdOrderByPositionAsc(request.getId())).thenAnswer(a -> stored);
    }

    @Test
    void reader_takes_semicolon_comma_tab_and_windows_1254() {
        String semi = "Ad;Soyad;Doğum tarihi;Cinsiyet;T.C. kimlik no;Pasaport no;Uyruk\n" + "Ayşe;Yılmaz;14.05.1990;K;" + TCKN + ";;\n";
        assertThat(PassengerListReader.read(semi, TODAY).ok()).isTrue();
        String comma = "ad,soyad,dogum tarihi,cinsiyet,pasaport no,uyruk\r\n\"Hans Peter\",Müller,1985-02-03,E,C01X00T47,DE\r\n";
        PassengerListReader.Result c = PassengerListReader.read(comma, TODAY);
        assertThat(c.ok()).isTrue();
        assertThat(c.passengers().get(0).firstName()).isEqualTo("Hans Peter");
        assertThat(c.passengers().get(0).identityType()).isEqualTo("PASSPORT");
        String tab = "Adı\tSoyadı\tDoğum tarihi\tCinsiyet\tT.C. kimlik no\nŞule\tÇınar\t01.01.2000\tKadın\t" + TCKN + "\n";
        assertThat(PassengerListReader.read(tab, TODAY).ok()).isTrue();
        byte[] cp1254 = semi.getBytes(Charset.forName("windows-1254"));
        PassengerListReader.Result w = PassengerListReader.read(cp1254, TODAY);
        assertThat(w.ok()).isTrue();
        assertThat(w.passengers().get(0).firstName()).isEqualTo("Ayşe");
        byte[] bom = ("\uFEFF" + semi).getBytes(StandardCharsets.UTF_8);
        assertThat(PassengerListReader.read(bom, TODAY).passengers().get(0).lastName()).isEqualTo("Yılmaz");
    }

    @Test
    void reader_reports_errors_by_row_without_values() {
        String text = "Ad;Soyad;Doğum tarihi;Cinsiyet;T.C. kimlik no;Pasaport no;Uyruk\n"
                + "Ayşe;Yılmaz;14.05.1990;K;" + TCKN + ";;\n"
                + "Mehmet;;31.02.1990;X;10000000147;;\n"
                + "John;Smith;01.01.2030;E;;AB12;\n";
        PassengerListReader.Result r = PassengerListReader.read(text, TODAY);
        assertThat(r.ok()).isFalse();
        assertThat(r.rows()).extracting(PassengerListReader.Row::line).containsExactly(2, 3, 4);
        assertThat(r.rows().get(0).errors()).isEmpty();
        assertThat(r.rows().get(1).errors()).contains("Soyad geçerli değil.", "Cinsiyet K ya da E olmalı.", "T.C. kimlik numarası geçerli değil.");
        assertThat(String.join(" ", r.rows().get(1).errors())).doesNotContain("10000000147");
        assertThat(r.rows().get(2).errors()).contains("Doğum tarihi geçerli değil.", "Pasaport numarası geçerli değil.");
        assertThat(PassengerListReader.read("x;y\n1;2", TODAY).fileErrors()).isNotEmpty();
    }

    @Test
    void upload_with_an_error_stores_nothing_then_a_good_list_is_stored_encrypted_and_masked() {
        GroupPassengerService s = service(KEY, Instant.parse("2026-12-31T10:00:00Z"));
        String bad = "Ad;Soyad;Doğum tarihi;Cinsiyet;T.C. kimlik no\nAyşe;Yılmaz;14.05.1990;K;123\n";
        PassengerCheck c = s.upload(customer, request.getId(), new PassengerUpload(null, bad, false));
        assertThat(c.saved()).isFalse();
        verify(passengers, never()).save(any());
        String good = "Ad;Soyad;Doğum tarihi;Cinsiyet;T.C. kimlik no\nAyşe;Yılmaz;14.05.1990;K;" + TCKN + "\n";
        String b64 = Base64.getEncoder().encodeToString(good.getBytes(StandardCharsets.UTF_8));
        assertThat(s.upload(customer, request.getId(), new PassengerUpload(b64, null, true)).saved()).isFalse(); // dry run
        PassengerCheck ok = s.upload(customer, request.getId(), new PassengerUpload(b64, null, false));
        assertThat(ok.saved()).isTrue();
        assertThat(stored).hasSize(1);
        assertThat(stored.get(0).getPayloadEnc()).doesNotContain("Ayşe").doesNotContain(TCKN);
        assertThat(stored.get(0).getDeleteAfter()).isEqualTo(LocalDate.parse("2027-04-04")); // 05.03 + 30 days
        PassengerView v = s.list(customer, request.getId()).get(0);
        assertThat(v.maskedIdentity()).isEqualTo("*******0146");
        assertThat(v.lastInitial()).isEqualTo("Y.");
        assertThat(v.birthYear()).isEqualTo(1990);
        assertThatThrownBy(() -> s.list(UUID.randomUUID(), request.getId())).isInstanceOf(com.waylo.crmservice.exception.ResourceNotFoundException.class);
    }

    @Test
    void only_accepted_requests_and_no_key_means_unavailable() {
        assertThatThrownBy(() -> service("", Instant.now()).upload(customer, request.getId(), new PassengerUpload(null, "x", false)))
                .isInstanceOf(GroupRequestException.class).hasFieldOrPropertyWithValue("code", "GROUP_PASSENGERS_UNAVAILABLE");
        ReflectionTestUtils.setField(request, "status", GroupRequest.Status.OFFERED);
        assertThatThrownBy(() -> service(KEY, Instant.now()).upload(customer, request.getId(), new PassengerUpload(null, "x", false)))
                .hasFieldOrPropertyWithValue("code", "GROUP_PASSENGERS_STATE");
    }

    @Test
    void export_escapes_formula_cells() {
        assertThat(GroupPassengerService.csvCell("=HYPERLINK(\"x\")")).isEqualTo("\"'=HYPERLINK(\"\"x\"\")\"");
        assertThat(GroupPassengerService.csvCell("+90")).isEqualTo("'+90");
        assertThat(GroupPassengerService.csvCell("-Ali")).isEqualTo("'-Ali");
        assertThat(GroupPassengerService.csvCell("@SUM")).isEqualTo("'@SUM");
        assertThat(GroupPassengerService.csvCell("Ayşe")).isEqualTo("Ayşe");
        GroupPassengerService s = service(KEY, Instant.parse("2026-12-31T10:00:00Z"));
        s.upload(customer, request.getId(), new PassengerUpload(null,
                "Ad;Soyad;Doğum tarihi;Cinsiyet;T.C. kimlik no\n-Ali;Veli;14.05.1990;E;" + TCKN + "\n", false));
        String csv = new String(s.exportCsv(request.getId()), StandardCharsets.UTF_8);
        assertThat(csv).startsWith("\uFEFFSıra;Ad;").contains("1;'-Ali;Veli;14.05.1990;E;T.C.;" + TCKN + ";TR");
    }

    @Test
    void purge_uses_the_business_day_of_the_fixed_clock() {
        // 21:30 UTC on 04.04.2027 is already 05.04 in Istanbul: rows with delete_after 04.04 are due
        service(KEY, Instant.parse("2027-04-04T21:30:00Z")).purgeDue();
        verify(passengers).deleteDue(LocalDate.parse("2027-04-05"));
        service(KEY, Instant.parse("2027-04-04T20:30:00Z")).purgeDue();
        verify(passengers).deleteDue(LocalDate.parse("2027-04-04"));
    }

    private static final String TCKN2 = "10000000078";

    @Test
    void d151_room_column_is_optional_checked_against_the_rooms_and_stored_encrypted() {
        ReflectionTestUtils.setField(request, "rooms", 2);
        GroupPassengerService s = service(KEY, Instant.parse("2026-12-31T10:00:00Z"));
        String head = "Ad;Soyad;Doğum tarihi;Cinsiyet;T.C. kimlik no;Oda\n";
        PassengerCheck bad = s.upload(customer, request.getId(), new PassengerUpload(null, head
                + "Ali;Veli;14.05.1990;E;" + TCKN + ";1\nAyşe;Kaya;14.05.1991;K;" + TCKN + ";3\nCan;Er;14.05.1992;E;" + TCKN + ";Mavi\n"
                + "Deniz;Su;14.05.1992;K;" + TCKN + ";Yeşil\n", false));
        assertThat(bad.saved()).isFalse();
        assertThat(bad.rows().get(1).errors()).containsExactly("Oda numarası 1 ile 2 arasında olmalı (teklif 2 oda için).");
        assertThat(bad.rows().get(2).ok()).isTrue();
        assertThat(bad.rows().get(3).errors().get(0)).startsWith("Teklif 2 oda için");
        assertThat(stored).isEmpty();
        PassengerCheck ok = s.upload(customer, request.getId(), new PassengerUpload(null, head
                + "Ali;Veli;14.05.1990;E;" + TCKN + ";01\nAyşe;Kaya;14.05.1991;K;" + TCKN + ";\n", false));
        assertThat(ok.saved()).isTrue();
        assertThat(stored.get(0).getPayloadEnc()).doesNotContain("Veli");
        List<PassengerView> list = s.list(customer, request.getId());
        assertThat(list.get(0).room()).isEqualTo("1");
        assertThat(list.get(1).room()).isNull();
        // old v1 rows stay readable
        assertThat(GroupPassengerService.deserialize(String.join("\u001F", "v1", "A", "B", "1990-01-01", "MALE", "TCKN", TCKN, "TR")).room()).isNull();
    }

    @Test
    void d151_add_remove_and_room_change_of_one_person() {
        ReflectionTestUtils.setField(request, "rooms", 2);
        doAnswer(a -> { stored.remove((GroupPassenger) a.getArgument(0)); return null; }).when(passengers).delete(any(GroupPassenger.class));
        GroupPassengerService s = service(KEY, Instant.parse("2026-12-31T10:00:00Z"));
        s.upload(customer, request.getId(), new PassengerUpload(null, "Ad;Soyad;Doğum tarihi;Cinsiyet;T.C. kimlik no;Oda\n"
                + "Ali;Veli;14.05.1990;E;" + TCKN + ";1\nAyşe;Kaya;14.05.1991;K;" + TCKN + ";2\n", false));
        PassengerCheck wrong = s.addOne(customer, request.getId(),
                new GroupDtos.PassengerOne("Can", "Er", "31.02.2000", "E", TCKN2, null, null, "3"));
        assertThat(wrong.saved()).isFalse();
        assertThat(wrong.rows().get(0).errors()).isNotEmpty();
        PassengerCheck added = s.addOne(customer, request.getId(),
                new GroupDtos.PassengerOne("Can", "Er", "01.02.2000", "E", TCKN2, null, null, "2"));
        assertThat(added.saved()).isTrue();
        assertThat(stored).hasSize(3);
        assertThat(stored.get(2).getPosition()).isEqualTo(3);
        assertThat(stored.get(2).getDeleteAfter()).isEqualTo(LocalDate.parse("2027-04-04"));
        s.removeOne(customer, request.getId(), 1);
        assertThat(stored).extracting(GroupPassenger::getPosition).containsExactly(1, 2);
        assertThat(s.changeRoom(customer, request.getId(), 2, "1").room()).isEqualTo("1");
        assertThatThrownBy(() -> s.changeRoom(customer, request.getId(), 2, "3")).isInstanceOf(GroupRequestException.class);
        assertThat(s.changeRoom(customer, request.getId(), 1, "").room()).isNull();
        GroupDtos.PrintList print = s.printList(customer, request.getId(), "ROOMS");
        assertThat(print.passengers()).extracting(GroupDtos.PrintPassenger::lastName).containsExactly("Kaya", "Er");
        assertThatThrownBy(() -> s.printList(UUID.randomUUID(), request.getId(), "ROOMS")).isNotInstanceOf(GroupRequestException.class);
    }
}
