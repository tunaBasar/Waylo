package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.ExtraBag;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.OfferExtras;
import com.waylo.flightseatinventoryservice.supplier.fx.TcmbFxService;
import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

/**
 * Duffel offer available_services of type baggage (GET /air/offers/{id}?return_available_services=true) to our extra
 * bags (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 2). Prices per piece are converted like the fare (TcmbFxService.toTry, the
 * offer token's rate and the same buffer). Pure functions, no I/O.
 */
public final class DuffelBagsMapper {

    private DuffelBagsMapper() {}

    /** One bag service in supplier currency (amount per piece). */
    public record BagService(String id, String passengerId, int passengerIndex, List<String> segmentIds,
                             List<Integer> segmentIndexes, String kind, Integer maxWeightKg, int maxQuantity,
                             BigDecimal supplierAmount, String currency) {}

    /** Every baggage service of the offer that belongs to one of its passengers and has a price. */
    public static List<BagService> bags(JsonNode offer) {
        List<String> passengerIds = DuffelOfferMapper.passengerIds(offer);
        List<String> segmentIds = new ArrayList<>();
        for (JsonNode s : offer.path("slices").path(0).path("segments")) segmentIds.add(s.path("id").asString(""));
        List<BagService> out = new ArrayList<>();
        for (JsonNode s : offer.path("available_services")) {
            if (!"baggage".equals(s.path("type").asString(""))) continue;
            String amount = DuffelOfferMapper.text(s, "total_amount");
            if (amount == null) continue;
            String passengerId = s.path("passenger_ids").path(0).asString("");
            int passengerIndex = passengerIds.indexOf(passengerId);
            if (passengerIndex < 0) continue;
            List<String> segs = new ArrayList<>();
            List<Integer> indexes = new ArrayList<>();
            for (JsonNode id : s.path("segment_ids")) {
                segs.add(id.asString());
                int i = segmentIds.indexOf(id.asString());
                if (i >= 0) indexes.add(i);
            }
            indexes.sort(Comparator.naturalOrder());
            JsonNode meta = s.path("metadata");
            String kind = "carry_on".equals(meta.path("type").asString("")) ? "CARRY_ON" : "CHECKED";
            Integer weight = meta.path("maximum_weight_kg").isNumber() ? meta.path("maximum_weight_kg").asInt() : null;
            int max = Math.max(1, s.path("maximum_quantity").asInt(1));
            out.add(new BagService(s.path("id").asString(), passengerId, passengerIndex, List.copyOf(segs),
                    List.copyOf(indexes), kind, weight, max, new BigDecimal(amount),
                    DuffelOfferMapper.text(s, "total_currency")));
        }
        out.sort(Comparator.comparingInt(BagService::passengerIndex).thenComparing(BagService::id));
        return out;
    }

    public static Optional<BagService> find(JsonNode offer, String id) {
        if (id == null) return Optional.empty();
        return bags(offer).stream().filter(b -> b.id().equals(id.trim())).findFirst();
    }

    /** The public extras of an offer in TRY; services in another currency than the fare are left out. */
    public static OfferExtras toExtras(JsonNode offer, TcmbFxService.Rate rate, BigDecimal bufferPercent) {
        List<ExtraBag> bags = new ArrayList<>();
        for (BagService b : bags(offer)) {
            if (b.currency() != null && !b.currency().toUpperCase(Locale.ROOT).equals(rate.currency())) continue;
            bags.add(new ExtraBag(b.id(), b.passengerIndex(), b.segmentIndexes(), b.kind(), b.maxWeightKg(),
                    b.maxQuantity(), TcmbFxService.toTry(b.supplierAmount(), rate.rate(), bufferPercent)));
        }
        return new OfferExtras("TRY", List.copyOf(bags));
    }
}
