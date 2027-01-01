package com.waylo.notificationservice.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

import java.util.UUID;

/** D149: the hotel's arrival facts (public read of hotel-service), printed in the order mail. */
@FeignClient(name = "hotel-service", contextId = "hotelArrivalClient", path = "/api/hotels")
public interface HotelArrivalClient {

    @GetMapping("/{id}/arrival-facts")
    Response arrivalFacts(@PathVariable("id") UUID hotelId);

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Response(boolean success, Facts data) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Facts(String checkInFrom, String checkInUntil, String checkOutUntil, String extrasDeposit, String extrasDepositText) {}
}
