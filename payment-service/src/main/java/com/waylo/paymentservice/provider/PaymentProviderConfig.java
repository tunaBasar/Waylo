package com.waylo.paymentservice.provider;

import com.waylo.paymentservice.provider.iyzico.IyzicoClient;
import com.waylo.paymentservice.provider.iyzico.IyzicoPaymentProvider;
import com.waylo.paymentservice.provider.iyzico.IyzicoSettings;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;

import java.math.BigDecimal;

/**
 * Selects the provider from {@code waylo.payments.provider}: TEST (default) or IYZICO (IYZICO-CONTRACT.md 1). The app
 * refuses to start when the provider is TEST under the {@code prod} profile, when the value is unknown, or when IYZICO lacks
 * a key or would go live without {@code waylo.payments.iyzico.allow-live=true}. Error messages name variables, never values.
 */
@Configuration
public class PaymentProviderConfig {

    @Bean
    public PaymentProvider paymentProvider(@Value("${waylo.payments.provider:}") String provider,
                                           @Value("${waylo.payments.iyzico.api-key:}") String apiKey,
                                           @Value("${waylo.payments.iyzico.secret-key:}") String secretKey,
                                           @Value("${waylo.payments.iyzico.base-url:}") String baseUrl,
                                           @Value("${waylo.payments.iyzico.allow-live:false}") boolean allowLive,
                                           @Value("${waylo.payments.iyzico.fee-reserve-rate:0.05}") BigDecimal feeReserveRate,
                                           @Value("${waylo.payments.test.hosted:false}") boolean testHosted,
                                           @Value("${waylo.payments.platform-organization-ids:}") String platformOrganizationIds,
                                           org.springframework.beans.factory.ObjectProvider<com.waylo.paymentservice.repository.SupplierPayoutAccountRepository> accounts,
                                           Environment environment) {
        if ("IYZICO".equalsIgnoreCase(provider == null ? "" : provider.trim())) {
            IyzicoSettings settings = new IyzicoSettings(apiKey, secretKey, baseUrl, allowLive, feeReserveRate).validate();
            // 4.5: Waylo's own ACTIVE iyzico sub-merchant, looked up lazily (the repository is created after this bean)
            java.util.function.Supplier<String> platformKey = () -> java.util.Arrays.stream(platformOrganizationIds.split(","))
                    .map(String::trim).filter(s -> !s.isEmpty()).map(java.util.UUID::fromString)
                    .map(id -> accounts.getObject().findByOrganizationId(id).orElse(null))
                    .filter(a -> a != null && a.getStatus() == com.waylo.paymentservice.domain.PayoutAccountStatus.ACTIVE
                            && IyzicoPaymentProvider.NAME.equals(a.getProvider()))
                    .map(com.waylo.paymentservice.domain.SupplierPayoutAccount::getSubMerchantKey).findFirst().orElse(null);
            return new IyzicoPaymentProvider(IyzicoClient.create(settings), platformKey);
        }
        return create(provider, environment.acceptsProfiles(Profiles.of("prod")),
                new IyzicoSettings(apiKey, secretKey, baseUrl, allowLive, feeReserveRate), testHosted);
    }

    static PaymentProvider create(String provider, boolean prodProfile) {
        return create(provider, prodProfile, new IyzicoSettings(null, null, null, false, null), false);
    }

    static PaymentProvider create(String provider, boolean prodProfile, IyzicoSettings iyzico) {
        return create(provider, prodProfile, iyzico, false);
    }

    /** testHosted: IYZICO-CONTRACT.md 3.7 TEST hosted mode (scripts/docker-compose.hosted-test.yml). */
    static PaymentProvider create(String provider, boolean prodProfile, IyzicoSettings iyzico, boolean testHosted) {
        String value = provider == null ? "" : provider.trim().toUpperCase();
        if (TestPaymentProvider.NAME.equals(value)) {
            if (prodProfile) {
                throw new IllegalStateException(
                        "waylo.payments.provider=TEST is not allowed with the prod profile, configure a real provider");
            }
            CheckoutMode.setTestHosted(testHosted);
            return new TestPaymentProvider(testHosted);
        }
        if (IyzicoPaymentProvider.NAME.equals(value)) {
            return new IyzicoPaymentProvider(IyzicoClient.create(iyzico.validate()));
        }
        throw new IllegalStateException("Unsupported or missing waylo.payments.provider '" + provider + "' (supported: TEST, IYZICO)");
    }
}
