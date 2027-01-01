package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.OrderClient;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * D150 (HOTEL-EARNINGS-0150.md): asks package-booking which hotel each escrow item belongs to. Money stays here, only
 * the hotel comes from package-booking. Chunks of 1000 ids (the limit of the internal call). An outage throws
 * (FeignException / OrderServiceUnavailableException), the caller decides whether that is fatal.
 */
@Component
public class ItemHotels {

    static final int CHUNK = 1000;

    private final OrderClient orderClient;

    public ItemHotels(OrderClient orderClient) {
        this.orderClient = orderClient;
    }

    public Map<UUID, OrderClient.ItemHotelDto> of(List<UUID> itemIds) {
        Map<UUID, OrderClient.ItemHotelDto> out = new HashMap<>();
        List<UUID> ids = itemIds.stream().filter(java.util.Objects::nonNull).distinct().toList();
        for (int i = 0; i < ids.size(); i += CHUNK) {
            List<UUID> part = new ArrayList<>(ids.subList(i, Math.min(ids.size(), i + CHUNK)));
            OrderClient.Envelope<List<OrderClient.ItemHotelDto>> res = orderClient.itemHotels(new OrderClient.ItemIdsRequest(part));
            if (res == null || res.data() == null) continue;
            for (OrderClient.ItemHotelDto d : res.data()) if (d != null && d.orderItemId() != null) out.put(d.orderItemId(), d);
        }
        return out;
    }
}
