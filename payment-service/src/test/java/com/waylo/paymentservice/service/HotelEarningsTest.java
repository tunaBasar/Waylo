package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.AuthAccessClient;
import com.waylo.paymentservice.client.OrderClient;
import com.waylo.paymentservice.domain.EscrowItem;
import com.waylo.paymentservice.domain.EscrowStatus;
import com.waylo.paymentservice.domain.Vertical;
import com.waylo.paymentservice.dto.HotelEarningsResponse;
import com.waylo.paymentservice.exception.AccessDeniedException;
import com.waylo.paymentservice.repository.EscrowItemRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** D150 "Otel otel": the hotels add up to the Kazançlar total of the same month, scope of a hotel manager. */
class HotelEarningsTest {

    EscrowItemRepository repo = mock(EscrowItemRepository.class);
    AuthAccessClient auth = mock(AuthAccessClient.class);
    ItemHotels itemHotels = mock(ItemHotels.class);
    PartnerEarningsService service = new PartnerEarningsService(repo, auth, itemHotels);
    UUID user = UUID.randomUUID();
    UUID org = UUID.randomUUID();
    UUID kas = UUID.randomUUID();
    UUID bodrum = UUID.randomUUID();
    YearMonth feb = YearMonth.of(2027, 2);
    List<EscrowItem> rows = new ArrayList<>();
    Map<UUID, OrderClient.ItemHotelDto> hotels = new HashMap<>();

    private EscrowItem item(UUID hotel, String name, int nights, EscrowStatus status, String gross, String commission,
                            String withholding, String net) {
        EscrowItem e = new EscrowItem();
        e.setOrderItemId(UUID.randomUUID());
        e.setOrderId(UUID.randomUUID());
        e.setSupplierOrganizationId(org);
        e.setVertical(Vertical.HOTEL);
        e.setGrossAmount(new BigDecimal(gross));
        e.setCommissionAmount(new BigDecimal(commission));
        e.setSupplierAmount(new BigDecimal(net));
        e.setWithholdingTaxAmount(new BigDecimal(withholding));
        e.setCurrency("TRY");
        e.setStatus(status);
        e.setHeldAt(Instant.parse("2027-02-10T10:00:00Z"));
        rows.add(e);
        if (hotel != null) hotels.put(e.getOrderItemId(), new OrderClient.ItemHotelDto(e.getOrderItemId(), org, hotel, name, nights));
        return e;
    }

    @BeforeEach
    void data() {
        // Tolga's February: Kaş 6.500 held, Bodrum 2.000 released
        item(kas, "Zincir Kaş", 3, EscrowStatus.HELD, "6500.00", "650.00", "58.56", "5791.44");
        item(bodrum, "Zincir Bodrum", 2, EscrowStatus.RELEASED, "2000.00", "200.00", "18.02", "1781.98");
        // order with two items, one refunded (partial refund of the order), one kept
        item(bodrum, "Zincir Bodrum", 1, EscrowStatus.RELEASED, "1000.00", "100.00", "9.01", "890.99");
        item(bodrum, "Zincir Bodrum", 1, EscrowStatus.REFUNDED, "1000.00", "100.00", "9.01", "900.00");
        // company exempt from stopaj
        item(kas, "Zincir Kaş", 1, EscrowStatus.HELD, "500.00", "50.00", "0.00", "450.00");
        // cancelled night, the company keeps its share (CANCEL_NO_REFUND is RELEASED)
        EscrowItem kept = item(kas, "Zincir Kaş", 1, EscrowStatus.RELEASED, "700.00", "70.00", "6.31", "623.69");
        kept.setSettlementReason("CANCEL_NO_REFUND");
        when(repo.findForSupplier(eq(org), any(), any())).thenReturn(rows);
        when(itemHotels.of(any())).thenReturn(hotels);
    }

    private void owner() {
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("ORGANIZATION_OWNER"), true, List.of()));
    }

    @Test
    void hotelsAddUpToTheKazanclarTotalOfTheSameMonth() {
        owner();
        HotelEarningsResponse r = service.byHotel(user, org, feb);
        var k = service.earnings(user, org, LocalDate.of(2027, 2, 1), LocalDate.of(2027, 2, 28));

        // both read the very same rows: month = Kazançlar from the 1st to the last day
        verify(repo, times(2)).findForSupplier(org, LocalDate.of(2027, 2, 1).atStartOfDay(ZoneOffset.UTC).toInstant(),
                LocalDate.of(2027, 3, 1).atStartOfDay(ZoneOffset.UTC).toInstant());
        assertThat(r.allHotels()).isTrue();
        assertThat(r.rows()).extracting(HotelEarningsResponse.Row::hotelName).containsExactly("Zincir Bodrum", "Zincir Kaş");
        HotelEarningsResponse.Row bod = r.rows().get(0);
        HotelEarningsResponse.Row ks = r.rows().get(1);
        assertThat(bod.nights()).isEqualTo(3);
        assertThat(bod.gross()).isEqualByComparingTo("3000.00");
        assertThat(bod.commission()).isEqualByComparingTo("300.00");
        assertThat(bod.withholding()).isEqualByComparingTo("27.03");
        assertThat(bod.net()).isEqualByComparingTo("2672.97");
        assertThat(bod.refunded()).isEqualByComparingTo("900.00");
        assertThat(ks.nights()).isEqualTo(5);
        assertThat(ks.withholding()).isEqualByComparingTo("64.87");
        assertThat(ks.net()).isEqualByComparingTo("6865.13");

        HotelEarningsResponse.Row t = r.totals().get(0);
        var kt = k.totalsByCurrency().get(0);
        assertThat(t.net()).isEqualByComparingTo(kt.held().add(kt.released()));
        assertThat(t.refunded()).isEqualByComparingTo(kt.refunded());
        assertThat(t.withholding()).isEqualByComparingTo(kt.totalWithholdingTax());
        assertThat(t.net()).isEqualByComparingTo(bod.net().add(ks.net()));
        assertThat(t.gross()).isEqualByComparingTo(bod.gross().add(ks.gross()));
        assertThat(t.commission()).isEqualByComparingTo("1070.00");
        // every number is gross - commission - withholding to the kuruş
        assertThat(t.gross().subtract(t.commission()).subtract(t.withholding())).isEqualByComparingTo(t.net());
        assertThat(k.items()).extracting(x -> x.hotelName()).contains("Zincir Kaş", "Zincir Bodrum");
    }

    @Test
    void kazanclarHotelFilter_onlyThatHotel() {
        owner();
        var k = service.earnings(user, org, LocalDate.of(2027, 2, 1), LocalDate.of(2027, 2, 28), kas);
        assertThat(k.items()).hasSize(3).allMatch(x -> kas.equals(x.hotelId()));
        assertThat(k.totals().held()).isEqualByComparingTo("6241.44");
    }

    @Test
    void hotelManager_seesOnlyHisHotel_notTheCompanyTotal() {
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("HOTEL_MANAGER"), false, List.of(kas)));
        HotelEarningsResponse r = service.byHotel(user, org, feb);
        assertThat(r.allHotels()).isFalse();
        assertThat(r.rows()).extracting(HotelEarningsResponse.Row::hotelId).containsExactly(kas);
        assertThat(r.totals().get(0).net()).isEqualByComparingTo("6865.13");
        assertThat(PartnerEarningsService.csv(r)).contains("Zincir Kaş").doesNotContain("Bodrum").contains("Toplam (otelleriniz)");
        // the company page (balance, all rows) stays closed
        assertThatThrownBy(() -> service.earnings(user, org, null, null)).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void itemOfAnotherCompany_neverCountedUnderAHotel() {
        EscrowItem e = rows.get(0);
        hotels.put(e.getOrderItemId(), new OrderClient.ItemHotelDto(e.getOrderItemId(), UUID.randomUUID(), kas, "Zincir Kaş", 3));
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("HOTEL_MANAGER"), false, List.of(kas)));
        assertThat(service.byHotel(user, org, feb).totals().get(0).net()).isEqualByComparingTo("1073.69");
    }

    @Test
    void hotelStaff_andHotelRoleWithoutHotels_areRefused() {
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(false, List.of("HOTEL_STAFF"), false, List.of(kas)));
        assertThatThrownBy(() -> service.byHotel(user, org, feb)).isInstanceOf(AccessDeniedException.class);
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("HOTEL_MANAGER"), false, List.of()));
        assertThatThrownBy(() -> service.byHotel(user, org, feb)).isInstanceOf(AccessDeniedException.class);
        // auth before D148 (allHotels missing) with a hotel role: fail closed
        when(auth.check(user, org, "FINANCE_READ")).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("HOTEL_MANAGER")));
        assertThatThrownBy(() -> service.byHotel(user, org, feb)).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void companyFundedDiscount_salesAreTheChargedAmount_likeTheMonthEnd() {
        owner();
        EscrowItem d = item(kas, "Zincir Kaş", 1, EscrowStatus.HELD, "1000.00", "90.00", "8.10", "801.90");
        d.setDiscountFundedBy("PARTNER");
        d.setChargedAmount(new BigDecimal("900.00"));
        HotelEarningsResponse.Row t = service.byHotel(user, org, feb).totals().get(0);
        assertThat(t.gross()).isEqualByComparingTo("11600.00");
        assertThat(t.gross().subtract(t.commission()).subtract(t.withholding())).isEqualByComparingTo(t.net());
    }

    @Test
    void csv_excelFriendly_totalLast() {
        owner();
        String csv = PartnerEarningsService.csv(service.byHotel(user, org, feb));
        String[] lines = csv.split("\r\n");
        assertThat(lines[0]).startsWith("\uFEFFAy;Otel;");
        assertThat(lines).hasSize(4);
        assertThat(lines[3]).startsWith("2027-02;Toplam;TRY;6;8;").contains(";9538,10;");
    }
}
