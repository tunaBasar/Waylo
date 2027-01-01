package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.PriceAlertEvent;
import com.waylo.notificationservice.text.MailText;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** D130: the hotel alert text names the stay, the wished total and links the search with dates, party and rooms. */
class HotelPriceAlertTextTest {

    private PriceAlertEvent event(UUID hotelId, String wished) {
        PriceAlertEvent e = new PriceAlertEvent();
        e.setEventType("PRICE_DROPPED");
        e.setCustomerId(UUID.randomUUID());
        e.setVertical("HOTEL");
        e.setOrigin("Antalya");
        e.setDestination(hotelId == null ? "*" : "Kaleiçi Pansiyon");
        e.setHotelId(hotelId);
        e.setTravelDate(LocalDate.of(2027, 2, 12));
        e.setCheckOut(LocalDate.of(2027, 2, 15));
        e.setAdults(2);
        e.setRooms(1);
        e.setChildrenAges("5,9");
        e.setOldPrice(new BigDecimal("10000.00"));
        e.setNewPrice(new BigDecimal("9400.00"));
        e.setCurrency("TRY");
        if (wished != null) e.setWishedPrice(new BigDecimal(wished));
        return e;
    }

    @Test
    void oneHotelWithItsLinkAndTheWishedTotal() {
        UUID h = UUID.randomUUID();
        String[] t = PriceAlertEventListener.text(event(h, "9500"), "https://waylo.test/", MailText.TR);
        assertThat(t[0]).startsWith("Fiyat düştü: Kaleiçi Pansiyon, 12 Şubat - 15 Şubat");
        assertThat(t[1]).contains("istediğiniz").contains("https://waylo.test/hotels/" + h + "?checkIn=2027-02-12&checkOut=2027-02-15&adults=2&rooms=1&childrenAges=5&childrenAges=9");
    }

    @Test
    void aCityAlertLinksTheCityList() {
        String[] t = PriceAlertEventListener.text(event(null, null), "https://waylo.test", MailText.TR);
        assertThat(t[0]).startsWith("Fiyat düştü: Antalya,");
        assertThat(t[1]).contains("/hotels?city=Antalya&checkIn=2027-02-12");
        assertThat(PriceAlertEventListener.stopLink("https://waylo.test/")).isEqualTo("https://waylo.test/price-alerts");
    }
}
