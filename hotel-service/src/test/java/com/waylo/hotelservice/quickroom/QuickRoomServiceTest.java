package com.waylo.hotelservice.quickroom;

import com.waylo.hotelservice.domain.CancellationPolicy;
import com.waylo.hotelservice.domain.MealPlan;
import com.waylo.hotelservice.dto.InventoryUpdateRequest;
import com.waylo.hotelservice.dto.RatePlanCreateRequest;
import com.waylo.hotelservice.dto.RatePlanResponse;
import com.waylo.hotelservice.dto.RateUpdateRequest;
import com.waylo.hotelservice.dto.RoomTypeCreateRequest;
import com.waylo.hotelservice.dto.RoomTypeResponse;
import com.waylo.hotelservice.exception.BusinessRuleException;
import com.waylo.hotelservice.quickroom.QuickRoomDtos.QuickRoomRequest;
import com.waylo.hotelservice.repository.HotelRoomTypeRepository;
import com.waylo.hotelservice.repository.RatePlanRepository;
import com.waylo.hotelservice.service.InventoryService;
import com.waylo.hotelservice.service.RatePlanService;
import com.waylo.hotelservice.service.RateService;
import com.waylo.hotelservice.service.RoomTypeService;
import jakarta.validation.Validation;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** D137 "Oda ekle": codes from the name, one transaction through the existing services with their own limits. */
class QuickRoomServiceTest {

    private final RoomTypeService roomTypes = mock(RoomTypeService.class);
    private final RatePlanService ratePlans = mock(RatePlanService.class);
    private final InventoryService inventory = mock(InventoryService.class);
    private final RateService rates = mock(RateService.class);
    private final HotelRoomTypeRepository rtRepo = mock(HotelRoomTypeRepository.class);
    private final RatePlanRepository rpRepo = mock(RatePlanRepository.class);
    private final Clock clock = Clock.fixed(Instant.parse("2027-01-01T09:00:00Z"), ZoneId.of("Europe/Istanbul"));
    private final QuickRoomService service = new QuickRoomService(roomTypes, ratePlans, inventory, rates, rtRepo, rpRepo,
            Validation.buildDefaultValidatorFactory().getValidator(), clock);
    private final UUID hotel = UUID.randomUUID(), user = UUID.randomUUID(), rtId = UUID.randomUUID(), rpId = UUID.randomUUID();

    @Test
    void codeFromTurkishName_uniquePerHotel_max30() {
        assertThat(CodeFromName.base("Deniz Manzaralı Çift", "ODA")).isEqualTo("DENIZ_MANZARALI_CIFT");
        assertThat(CodeFromName.base("Işıklı Göl Şöminesi", "ODA")).isEqualTo("ISIKLI_GOL_SOMINESI");
        assertThat(CodeFromName.base("!", "ODA")).isEqualTo("ODA");
        Set<String> taken = Set.of("ODA", "ODA_2");
        assertThat(CodeFromName.unique("ODA", taken::contains)).isEqualTo("ODA_3");
        String longName = CodeFromName.base("Çok uzun bir oda adı ki otuz karakteri geçer", "ODA");
        assertThat(longName.length()).isLessThanOrEqualTo(30);
        assertThat(CodeFromName.unique(longName, c -> c.equals(longName))).hasSizeLessThanOrEqualTo(30).endsWith("_2");
    }

    private void stubCreates() {
        when(roomTypes.create(eq(hotel), any())).thenReturn(new RoomTypeResponse(rtId, hotel, "DENIZ", "Deniz", null, 2, 0, 2, null, null, 0L, null, null));
        when(ratePlans.create(eq(hotel), any())).thenReturn(new RatePlanResponse(rpId, hotel, "P", "p", null, MealPlan.BREAKFAST,
                CancellationPolicy.FREE_CANCELLATION, 3, null, 0L, null, null));
    }

    @Test
    void oneRequest_roomPlanAnd365Nights_inOrder_codesNeverAsked() {
        stubCreates();
        when(rtRepo.existsByHotelIdAndCode(hotel, "DENIZ")).thenReturn(true);
        service.create(hotel, user, new QuickRoomRequest("Deniz", 6, 2, new BigDecimal("1500"), true, 3, null, null));

        InOrder o = inOrder(roomTypes, ratePlans, inventory, rates);
        var rt = ArgumentCaptor.forClass(RoomTypeCreateRequest.class);
        o.verify(roomTypes).create(eq(hotel), rt.capture());
        assertThat(rt.getValue().code()).isEqualTo("DENIZ_2");
        assertThat(rt.getValue().maxOccupancy()).isEqualTo(2);
        var rp = ArgumentCaptor.forClass(RatePlanCreateRequest.class);
        o.verify(ratePlans).create(eq(hotel), rp.capture());
        assertThat(rp.getValue().code()).isEqualTo("DENIZ_KAHVALTI_DAHIL");
        assertThat(rp.getValue().mealPlan()).isEqualTo(MealPlan.BREAKFAST);
        assertThat(rp.getValue().freeCancellationDaysBefore()).isEqualTo(3);
        var inv = ArgumentCaptor.forClass(InventoryUpdateRequest.class);
        o.verify(inventory).updateInventory(eq(hotel), eq(user), inv.capture());
        assertThat(inv.getValue().items()).hasSize(365).allSatisfy(i -> assertThat(i.allotment()).isEqualTo(6));
        assertThat(inv.getValue().items().get(0).stayDate()).isEqualTo(LocalDate.of(2027, 1, 1));
        var rr = ArgumentCaptor.forClass(RateUpdateRequest.class);
        o.verify(rates).updateRates(eq(hotel), rr.capture());
        assertThat(rr.getValue().items()).hasSize(365).allSatisfy(i -> {
            assertThat(i.amount()).isEqualByComparingTo("1500");
            assertThat(i.currency()).isEqualTo("TRY");
            assertThat(i.occupancy()).isEqualTo(2);
        });
    }

    @Test
    void notRefundableWithoutDays_roomOnly_ownCodesUnderGelismis() {
        stubCreates();
        service.create(hotel, user, new QuickRoomRequest("Bahçe", 1, 3, new BigDecimal("900"), false, null, "BAHCE", "BAHCE_ODA"));
        var rt = ArgumentCaptor.forClass(RoomTypeCreateRequest.class);
        verify(roomTypes).create(eq(hotel), rt.capture());
        assertThat(rt.getValue().code()).isEqualTo("BAHCE");
        var rp = ArgumentCaptor.forClass(RatePlanCreateRequest.class);
        verify(ratePlans).create(eq(hotel), rp.capture());
        assertThat(rp.getValue().code()).isEqualTo("BAHCE_ODA");
        assertThat(rp.getValue().cancellationPolicy()).isEqualTo(CancellationPolicy.NON_REFUNDABLE);
        assertThat(rp.getValue().mealPlan()).isEqualTo(MealPlan.ROOM_ONLY);
        verify(rtRepo, never()).existsByHotelIdAndCode(any(), anyString());
    }

    @Test
    void aLimitOfTheExistingServiceStopsEverything() {
        when(roomTypes.create(eq(hotel), any())).thenThrow(new BusinessRuleException("LIMIT_REACHED", "Maximum"));
        assertThatThrownBy(() -> service.create(hotel, user, new QuickRoomRequest("Deniz", 6, 2, new BigDecimal("1500"), true, 3, null, null)))
                .isInstanceOf(BusinessRuleException.class);
        verifyNoInteractions(ratePlans, inventory, rates);
    }
}
