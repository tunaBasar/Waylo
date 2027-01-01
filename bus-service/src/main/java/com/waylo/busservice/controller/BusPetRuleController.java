package com.waylo.busservice.controller;

import com.waylo.busservice.dto.ApiResponse;
import com.waylo.busservice.service.CompanySettingsService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** D143: public pet rule of a bus company, shown before buying. {petRule: null} when the company said nothing. */
@RestController
public class BusPetRuleController {

    public record PetRuleResponse(UUID organizationId, String petRule) {}

    private final CompanySettingsService settings;

    public BusPetRuleController(CompanySettingsService settings) {
        this.settings = settings;
    }

    @GetMapping("/api/bus-trips/pet-rule")
    public ApiResponse<PetRuleResponse> petRule(@RequestParam UUID organizationId) {
        return ApiResponse.of(new PetRuleResponse(organizationId, settings.petRuleOf(organizationId)));
    }
}
