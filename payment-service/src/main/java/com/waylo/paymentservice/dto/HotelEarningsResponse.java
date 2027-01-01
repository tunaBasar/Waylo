package com.waylo.paymentservice.dto;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/**
 * D150 "Otel otel" (HOTEL-EARNINGS-0150.md): one month (UTC days of heldAt, the same rows as Kazançlar with the first and
 * last day of the month) added up per hotel and currency from the stored escrow rows. allHotels false: the caller sees
 * only his hotels, the total is the sum of those rows.
 *
 * Per row: nights = room nights of the items not refunded; gross = brüt of the items not refunded; commission and
 * withholding of the items not refunded (withholding 0 once reversed); net = held + released company share (Kazançlar
 * "Bekleyen" + "Serbest bırakılan"); refunded = company share of the refunded items (Kazançlar "İade edilen").
 */
public record HotelEarningsResponse(String month, String from, String to, boolean allHotels, List<Row> rows, List<Row> totals) {

    /** hotelId null: items whose hotel is not known (only in an organization-wide answer); totals rows have no hotel. */
    public record Row(UUID hotelId, String hotelName, String currency, int items, int nights, BigDecimal gross,
                      BigDecimal commission, BigDecimal withholding, BigDecimal net, BigDecimal refunded) {}
}
