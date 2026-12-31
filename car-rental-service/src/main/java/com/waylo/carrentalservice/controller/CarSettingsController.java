package com.waylo.carrentalservice.controller;

import com.waylo.carrentalservice.config.CarSettings;
import com.waylo.carrentalservice.dto.ApiResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Public, no customer data (PERSONA-FIXES 11.5): private persons learn before they apply whether private listings are open. */
@RestController
public class CarSettingsController {

    public record CarSettingsResponse(boolean individualListingsOpen) {}

    private final CarSettings settings;

    public CarSettingsController(CarSettings settings) {
        this.settings = settings;
    }

    @GetMapping("/api/car-settings")
    public ApiResponse<CarSettingsResponse> settings() {
        return ApiResponse.of(new CarSettingsResponse(settings.individualPartnersEnabled()));
    }
}
