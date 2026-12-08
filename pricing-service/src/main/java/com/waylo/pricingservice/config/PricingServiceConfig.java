package com.waylo.pricingservice.config;

import com.waylo.pricingservice.filter.AdminRoleFilter;
import com.waylo.pricingservice.repository.CampaignRepository;
import com.waylo.pricingservice.repository.PromoCodeRepository;
import com.waylo.pricingservice.repository.PromoReservationRepository;
import com.waylo.pricingservice.repository.TaxRateRepository;
import com.waylo.pricingservice.service.AdminService;
import com.waylo.pricingservice.service.PreviewService;
import com.waylo.pricingservice.service.QuoteLogic;
import com.waylo.pricingservice.service.QuoteService;
import com.waylo.pricingservice.service.TaxService;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Clock;
import java.util.Optional;

@Configuration
public class PricingServiceConfig {

    @Bean
    public QuoteLogic quoteLogic() {
        return new QuoteLogic(Optional.empty());
    }

    @Bean
    public Clock clock() {
        return Clock.systemUTC();
    }

    @Bean
    public TaxService taxService(TaxRateRepository taxRateRepo, Clock clock) {
        return new TaxService(taxRateRepo, clock);
    }

    @Bean
    public QuoteService quoteService(QuoteLogic quoteLogic,
                                     CampaignRepository campaignRepo,
                                     PromoCodeRepository promoCodeRepo,
                                     PromoReservationRepository reservationRepo,
                                     TaxService taxService) {
        return new QuoteService(quoteLogic, campaignRepo, promoCodeRepo, reservationRepo, taxService);
    }

    @Bean
    public PreviewService previewService(QuoteLogic quoteLogic,
                                         CampaignRepository campaignRepo,
                                         TaxService taxService,
                                         Clock clock) {
        return new PreviewService(quoteLogic, campaignRepo, taxService, clock);
    }

    @Bean
    public AdminService adminService(CampaignRepository campaignRepo,
                                     PromoCodeRepository promoCodeRepo,
                                     TaxRateRepository taxRateRepo,
                                     Clock clock) {
        return new AdminService(campaignRepo, promoCodeRepo, taxRateRepo, clock);
    }

    // AdminRoleFilter is a @Component bean, auto-discovered. /internal is guarded by service-auth-common.
}
