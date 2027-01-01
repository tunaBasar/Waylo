package com.waylo.flightseatinventoryservice.controller;

import com.waylo.flightseatinventoryservice.dto.ApiResponse;
import com.waylo.flightseatinventoryservice.supplier.FareCalendarService;
import com.waylo.flightseatinventoryservice.supplier.FlightSupplierRouter;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.FareDay;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.FlightOffer;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.OfferSearch;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.SeatMap;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

/** Public offers. Offer ids are signed and short-lived, see FLIGHT-SUPPLIER-CONTRACT.md. */
@RestController
@RequestMapping("/api/flight-offers")
public class FlightOfferController {

    /** Set when Duffel did not answer and only INTERNAL offers are returned (DUFFEL-ADAPTER-CONTRACT.md 2.1). */
    static final String PARTIAL_HEADER = "X-Waylo-Partial";

    private final FlightSupplierRouter supplier;
    private final FareCalendarService fareCalendar;

    public FlightOfferController(FlightSupplierRouter supplier, FareCalendarService fareCalendar) {
        this.supplier = supplier;
        this.fareCalendar = fareCalendar;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<FlightOffer>>> search(
            @RequestParam String from, @RequestParam String to,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(defaultValue = "1") int adults,
            @RequestParam(required = false) String cabin,
            @RequestParam(required = false) List<Integer> childAges,
            @RequestParam(required = false) List<Integer> infantAges) {
        FlightSupplierRouter.SearchResult r = supplier.search(new OfferSearch(from, to, date, adults, cabin, childAges,
                infantAges));
        var response = ResponseEntity.ok();
        if (r.partial()) response.header(PARTIAL_HEADER, "DUFFEL");
        return response.body(ApiResponse.of(r.offers()));
    }

    /** Low-fare date strip, see SEARCH-DISCOVERY-CONTRACT.md section 10. */
    @GetMapping("/calendar")
    public ApiResponse<List<FareDay>> calendar(
            @RequestParam String from, @RequestParam String to,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
            @RequestParam(defaultValue = "7") int days,
            @RequestParam(defaultValue = "1") int adults,
            @RequestParam(required = false) String cabin,
            @RequestParam(required = false) List<Integer> childAges,
            @RequestParam(required = false) List<Integer> infantAges) {
        OfferSearch.requireParty(adults, childAges, infantAges);
        int children = childAges == null ? 0 : childAges.size();
        return ApiResponse.of(fareCalendar.calendar(from, to, start, days, adults, OfferSearch.normaliseCabin(cabin),
                children));
    }

    @GetMapping("/{offerId}")
    public ApiResponse<FlightOffer> get(@PathVariable String offerId,
                                        @RequestParam(defaultValue = "1") int adults,
                                        @RequestParam(required = false) List<Integer> childAges,
                                        @RequestParam(required = false) List<Integer> infantAges) {
        OfferSearch.requireParty(adults, childAges, infantAges);
        return ApiResponse.of(supplier.getOffer(offerId, adults, childAges == null ? List.of() : childAges,
                infantAges == null ? List.of() : infantAges));
    }

    /**
     * i2-4 (3): the same flight searched again for a dead, used or expired offer. kind SAME: go on silently with offer;
     * CHANGED: the same flight at newTotal instead of oldTotal (ask); GONE: the flight is no longer sold.
     */
    @GetMapping("/{offerId}/again")
    public ApiResponse<com.waylo.flightseatinventoryservice.supplier.duffel.DuffelFlightSupplier.Refind> again(@PathVariable String offerId) {
        return ApiResponse.of(supplier.refind(offerId));
    }

    /** i2-4 (hog): the detail page's own offer for this flight (SAME/CHANGED/GONE, or SHARED = keep the one you have). */
    @GetMapping("/{offerId}/own")
    public ApiResponse<com.waylo.flightseatinventoryservice.supplier.duffel.DuffelFlightSupplier.Refind> own(@PathVariable String offerId) {
        return ApiResponse.of(supplier.ownOffer(offerId));
    }

    /** Duffel seat map in TRY (SEAT-MAP-CONTRACT.md 6.2); INTERNAL offers 404 SEAT_MAP_NOT_AVAILABLE. */
    @GetMapping("/{offerId}/seat-map")
    public ApiResponse<SeatMap> seatMap(@PathVariable String offerId) {
        return ApiResponse.of(supplier.seatMap(offerId));
    }

    /** Duffel extra bags in TRY (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 2); INTERNAL offers 404 EXTRAS_NOT_AVAILABLE. */
    @GetMapping("/{offerId}/extras")
    public ApiResponse<com.waylo.flightseatinventoryservice.supplier.SupplierDtos.OfferExtras> extras(
            @PathVariable String offerId) {
        return ApiResponse.of(supplier.extras(offerId));
    }
}
