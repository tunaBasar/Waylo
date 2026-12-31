package com.waylo.busservice.dto;

import com.waylo.busservice.domain.Gender;
import com.waylo.busservice.domain.SeatBlock;
import com.waylo.busservice.domain.SeatLayout;
import com.waylo.busservice.domain.TripStatus;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/** DECISIONS-3112 3.2 and 3.3: the partner seat plan ("Koltuk planı") and the seats the company sold itself. */
public final class SeatPlanDtos {

    private SeatPlanDtos() { }

    /** gender: required when the neighbour seat is still free on the segment (SEAT_BLOCK_GENDER_REQUIRED). */
    public record SeatBlockItem(@Min(1) int seatNo, Gender gender) { }

    public record SeatBlockRequest(@Min(0) int fromSeq, @Min(1) int toSeq,
                                   @NotNull @Size(min = 1, max = 60) List<@Valid SeatBlockItem> seats,
                                   @Size(max = 150) String name, @Size(max = 300) String note) { }

    public record SeatBlockResponse(UUID id, int seatNo, int fromSeq, int toSeq, Gender gender, String name, String note,
                                    Instant createdAt) {
        public static SeatBlockResponse of(SeatBlock b) {
            return new SeatBlockResponse(b.id, b.seatNo, b.fromSeq, b.toSeq, b.gender, b.passengerName, b.note, b.createdAt);
        }
    }

    /** FREE, WAYLO_SOLD (paid Waylo ticket), HELD (Waylo hold, not paid yet), COMPANY_SOLD (a block of the company). */
    public enum SeatPlanState { FREE, WAYLO_SOLD, HELD, COMPANY_SOLD }

    /** blockId is set for COMPANY_SOLD only; Waylo tickets show neither name nor identity on this screen. */
    public record SeatPlanSeat(int seatNo, SeatPlanState state, Gender gender, UUID blockId, boolean neighbourFree) { }

    public record SeatPlanStop(int seq, String city, String terminalName, LocalDateTime departureAt) { }

    public record SeatPlan(UUID tripId, String code, TripStatus tripStatus, LocalDateTime departureAt, SeatLayout layout,
                           int rowCount, int fromSeq, int toSeq, List<SeatPlanStop> stops, List<SeatPlanSeat> seats,
                           List<SeatBlockResponse> blocks) { }
}
