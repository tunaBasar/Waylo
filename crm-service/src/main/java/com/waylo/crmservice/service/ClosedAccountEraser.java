package com.waylo.crmservice.service;

import com.waylo.crmservice.repository.FavouriteHotelRepository;
import com.waylo.crmservice.repository.PriceAlertRepository;
import com.waylo.crmservice.repository.TravellerRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/**
 * D144 2: what nobody needs after an account is closed: saved travellers (names, birth dates, identity numbers),
 * favourite hotels and price alerts. Orders and invoices stay elsewhere (legal retention). Idempotent: a second event
 * deletes nothing more.
 */
@Service
public class ClosedAccountEraser {

    private static final Logger log = LoggerFactory.getLogger(ClosedAccountEraser.class);

    private final TravellerRepository travellers;
    private final FavouriteHotelRepository favourites;
    private final PriceAlertRepository alerts;

    public ClosedAccountEraser(TravellerRepository travellers, FavouriteHotelRepository favourites, PriceAlertRepository alerts) {
        this.travellers = travellers;
        this.favourites = favourites;
        this.alerts = alerts;
    }

    @Transactional
    public void erase(UUID customerId) {
        int t = travellers.deleteAllOfCustomer(customerId);
        int f = favourites.deleteAllOfCustomer(customerId);
        int a = alerts.deleteAllOfCustomer(customerId);
        log.info("[CRM] closed account: {} travellers, {} favourites, {} price alerts deleted", t, f, a);
    }
}
