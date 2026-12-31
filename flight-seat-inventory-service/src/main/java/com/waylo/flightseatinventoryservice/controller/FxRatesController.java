package com.waylo.flightseatinventoryservice.controller;

import com.waylo.flightseatinventoryservice.dto.ApiResponse;
import com.waylo.flightseatinventoryservice.supplier.fx.FxRatesReadService;
import com.waylo.flightseatinventoryservice.supplier.fx.FxRatesReadService.DisplayRates;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Public TCMB rates for the "yaklaşık € 65" display (DECISIONS-3112-CONTRACT 9.2). No customer data. */
@RestController
@RequestMapping("/api/fx-rates")
public class FxRatesController {

    private final FxRatesReadService rates;

    public FxRatesController(FxRatesReadService rates) { this.rates = rates; }

    @GetMapping
    public ApiResponse<DisplayRates> current() {
        return ApiResponse.of(rates.current());
    }
}
