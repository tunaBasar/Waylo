package com.waylo.hotelservice.report;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public final class ReportDtos {

    private ReportDtos() {}

    /** Amount per currency. Hotels of a chain may price in different currencies, they are never added together. */
    public record Money(String currency, BigDecimal amount) {}

    public record LeadTimeBucket(String key, int fromDays, Integer toDays, int bookings) {}

    /**
     * One month of one hotel or of the whole chain, from stored rows only.
     * guestPaid*: what the guest paid for Waylo bookings (quote night prices), before Waylo's commission.
     * The amount the hotel receives is not known in this service and is not shown here.
     */
    public record MonthReport(
            String month,
            List<UUID> hotelIds,
            int availableNights,
            int wayloSoldNights,
            int ownSoldNights,
            int soldNights,
            BigDecimal occupancyPercent,
            List<Money> guestPaidRevenue,
            List<Money> guestPaidPerSoldNight,
            List<Money> guestPaidPerAvailableNight,
            int wayloBookings,
            int cancellations,
            List<LeadTimeBucket> leadTime) {}
}
