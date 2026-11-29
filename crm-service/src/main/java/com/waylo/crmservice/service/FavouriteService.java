package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.FavouriteHotel;
import com.waylo.crmservice.dto.FavouriteDtos.FavouriteHotelResponse;
import com.waylo.crmservice.exception.BusinessRuleException;
import com.waylo.crmservice.repository.FavouriteHotelRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Favourite hotels, own data only (the caller's id always comes from the gateway). */
@Service
public class FavouriteService {

    static final int MAX_FAVOURITES = 200;

    private final FavouriteHotelRepository favourites;

    public FavouriteService(FavouriteHotelRepository favourites) {
        this.favourites = favourites;
    }

    @Transactional(readOnly = true)
    public List<FavouriteHotelResponse> list(UUID customerId) {
        return favourites.findByCustomerIdOrderByCreatedAtDesc(customerId).stream()
                .map(f -> new FavouriteHotelResponse(f.getHotelId(), f.getCreatedAt()))
                .toList();
    }

    /** Idempotent add: an existing favourite is left untouched (also when the limit is reached). */
    @Transactional
    public void add(UUID customerId, UUID hotelId) {
        if (favourites.existsByCustomerIdAndHotelId(customerId, hotelId)) return;
        if (favourites.countByCustomerId(customerId) >= MAX_FAVOURITES) {
            throw new BusinessRuleException("FAVOURITES_LIMIT", "En fazla " + MAX_FAVOURITES + " favori otel ekleyebilirsiniz.");
        }
        favourites.save(new FavouriteHotel(customerId, hotelId, Instant.now()));
    }

    /** Idempotent remove. */
    @Transactional
    public void remove(UUID customerId, UUID hotelId) {
        favourites.deleteByCustomerIdAndHotelId(customerId, hotelId);
    }
}
