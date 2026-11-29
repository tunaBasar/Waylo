package com.waylo.hotelservice.discovery;

import com.waylo.hotelservice.domain.CatalogStatus;
import com.waylo.hotelservice.domain.DailyInventory;
import com.waylo.hotelservice.domain.DailyRate;
import com.waylo.hotelservice.domain.HotelRoomType;
import com.waylo.hotelservice.domain.RatePlan;
import jakarta.persistence.EntityManager;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

/**
 * Loads everything a set of hotels needs to price 1-night stays over a date window in four queries
 * (active room types, active rate plans, inventory rows, rate rows), whatever the number of hotels or nights.
 */
@Repository
public class HotelDiscoveryRepository {

    private final EntityManager em;

    public HotelDiscoveryRepository(EntityManager em) {
        this.em = em;
    }

    /** Pricing inputs of many hotels for the nights [firstNight, lastNight] (both inclusive). */
    public record Snapshot(List<HotelRoomType> roomTypes, List<RatePlan> ratePlans,
                           List<DailyInventory> inventory, List<DailyRate> rates) {}

    /** Runs in a transaction so the RLS tenant context (TenantAwareJpaDialect) is applied. */
    @Transactional(readOnly = true)
    public Snapshot load(Collection<UUID> hotelIds, LocalDate firstNight, LocalDate lastNight) {
        if (hotelIds.isEmpty()) {
            return new Snapshot(List.of(), List.of(), List.of(), List.of());
        }
        List<HotelRoomType> roomTypes = em.createQuery(
                        "SELECT r FROM HotelRoomType r WHERE r.hotelId IN :ids AND r.status = :status",
                        HotelRoomType.class)
                .setParameter("ids", hotelIds).setParameter("status", CatalogStatus.ACTIVE).getResultList();
        List<RatePlan> ratePlans = em.createQuery(
                        "SELECT p FROM RatePlan p WHERE p.hotelId IN :ids AND p.status = :status", RatePlan.class)
                .setParameter("ids", hotelIds).setParameter("status", CatalogStatus.ACTIVE).getResultList();
        List<DailyInventory> inventory = em.createQuery(
                        "SELECT d FROM DailyInventory d WHERE d.hotelId IN :ids "
                                + "AND d.stayDate BETWEEN :from AND :to", DailyInventory.class)
                .setParameter("ids", hotelIds).setParameter("from", firstNight).setParameter("to", lastNight)
                .getResultList();
        List<DailyRate> rates = em.createQuery(
                        "SELECT r FROM DailyRate r WHERE r.hotelId IN :ids "
                                + "AND r.stayDate BETWEEN :from AND :to", DailyRate.class)
                .setParameter("ids", hotelIds).setParameter("from", firstNight).setParameter("to", lastNight)
                .getResultList();
        return new Snapshot(roomTypes, ratePlans, inventory, rates);
    }
}
