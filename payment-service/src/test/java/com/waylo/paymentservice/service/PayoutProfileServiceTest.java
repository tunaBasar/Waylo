package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.AuthAccessClient;
import com.waylo.paymentservice.domain.BankAccountStatus;
import com.waylo.paymentservice.domain.PartnerBankAccount;
import com.waylo.paymentservice.domain.PayoutAccountStatus;
import com.waylo.paymentservice.domain.PayoutProfile;
import com.waylo.paymentservice.domain.SupplierPayoutAccount;
import com.waylo.paymentservice.dto.PayoutProfileDtos;
import com.waylo.paymentservice.exception.BadRequestException;
import com.waylo.paymentservice.exception.BusinessRuleException;
import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.provider.ProviderException;
import com.waylo.paymentservice.provider.TestPaymentProvider;
import com.waylo.paymentservice.repository.PartnerBankAccountRepository;
import com.waylo.paymentservice.repository.PayoutProfileRepository;
import com.waylo.paymentservice.repository.SupplierPayoutAccountRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** IYZICO-CONTRACT.md 2.2-2.6 with mocked repositories (no database). */
class PayoutProfileServiceTest {

    private static final UUID ORG = UUID.randomUUID();
    private static final UUID OWNER = UUID.randomUUID();
    private static final UUID ADMIN = UUID.randomUUID();

    private final AuthAccessClient auth = mock(AuthAccessClient.class);
    private final PayoutProfileRepository profiles = mock(PayoutProfileRepository.class);
    private final PartnerBankAccountRepository banks = mock(PartnerBankAccountRepository.class);
    private final SupplierPayoutAccountRepository accounts = mock(SupplierPayoutAccountRepository.class);
    private final IbanCrypto crypto = new IbanCrypto(Base64.getEncoder().encodeToString(new byte[32]));
    private final Clock clock = Clock.fixed(Instant.parse("2026-12-08T10:00:00Z"), ZoneOffset.UTC);

    final com.waylo.paymentservice.event.PaymentEventPublisher events = mock(com.waylo.paymentservice.event.PaymentEventPublisher.class);

    private PayoutProfileService service(PaymentProvider provider, String platformIds) {
        return new PayoutProfileService(new PayoutAccess(auth), profiles, banks, accounts, crypto, provider, platformIds, clock, events);
    }

    @BeforeEach
    void setUp() {
        when(auth.check(eq(OWNER), eq(ORG), anyString())).thenReturn(new AuthAccessClient.AccessDecision(true, List.of("ORGANIZATION_OWNER")));
        when(profiles.findByOrganizationIdForUpdate(ORG)).thenReturn(Optional.empty());
        when(profiles.saveAndFlush(any())).thenAnswer(i -> i.getArgument(0));
        when(accounts.findByOrganizationId(any())).thenReturn(Optional.empty());
        when(banks.findByOrganizationId(any())).thenReturn(Optional.empty());
    }

    private static PayoutProfileDtos.PayoutProfileRequest ltd(String tckn, String vkn) {
        return new PayoutProfileDtos.PayoutProfileRequest("LIMITED_OR_JOINT_STOCK_COMPANY", "Demo Turizm Ltd. Şti.", "Ayşe", "Yılmaz",
                tckn, "Kadıköy", vkn, "Moda Cad. No 1", "İstanbul", "finans@demo.com.tr", "0532 123 45 67", "EXEMPT", "x", null);
    }

    private PartnerBankAccount bank(String holder, BankAccountStatus status) {
        PartnerBankAccount b = new PartnerBankAccount();
        b.setId(UUID.randomUUID());
        b.setOrganizationId(ORG);
        b.setAccountHolderName(holder);
        b.setIbanCiphertext(crypto.encrypt("TR330006100519786457841326"));
        b.setIbanLast4("1326");
        b.setStatus(status);
        return b;
    }

    private PayoutProfile submitted() {
        service(new TestPaymentProvider(), "").put(OWNER, ORG, ltd("10000000146", "1234567890"));
        ArgumentCaptor<PayoutProfile> c = ArgumentCaptor.forClass(PayoutProfile.class);
        verify(profiles).saveAndFlush(c.capture());
        PayoutProfile p = c.getValue();
        p.setStatus(PayoutProfile.Status.SUBMITTED);
        when(profiles.findByIdForUpdate(p.getId())).thenReturn(Optional.of(p));
        return p;
    }

    @Test
    void putValidatesAndStoresSecretsEncryptedAsDraft() {
        PayoutProfileDtos.PayoutProfileResponse r = service(new TestPaymentProvider(), "").put(OWNER, ORG, ltd("10000000146", "1234567890"));
        assertThat(r.status()).isEqualTo(PayoutProfile.Status.DRAFT);
        assertThat(r.identityLast4()).isEqualTo("0146");
        assertThat(r.taxNumberLast4()).isEqualTo("7890");
        assertThat(r.gsmNumber()).isEqualTo("+905321234567");
        // a partner cannot mark itself exempt (9: an admin decides)
        assertThat(r.withholdingStatus()).isEqualTo(PayoutProfile.Withholding.WITHHOLD);
        ArgumentCaptor<PayoutProfile> c = ArgumentCaptor.forClass(PayoutProfile.class);
        verify(profiles).saveAndFlush(c.capture());
        assertThat(c.getValue().getIdentityCiphertext()).doesNotContain("10000000146");
        assertThat(crypto.decrypt(c.getValue().getIdentityCiphertext())).isEqualTo("10000000146");
        assertThat(r.toString()).doesNotContain("10000000146").doesNotContain("1234567890");
    }

    private static PayoutProfileDtos.PayoutProfileRequest withEmail(String email) {
        return new PayoutProfileDtos.PayoutProfileRequest("PERSONAL", "Ayşe Yılmaz", "Ayşe", "Yılmaz", "10000000146", null, null,
                "Moda Cad. No 1", "İstanbul", email, "05321234567", null, null, null);
    }

    @Test
    void reservedDomainsAndPlusAddressesAreRejectedUpFront() {
        PayoutProfileService s = service(new TestPaymentProvider(), "");
        for (String bad : List.of("a+b@x.com", "a@x.test", "a@x.LOCAL", "a@x.example", "a@x.invalid", "a@host.localhost")) {
            assertThatThrownBy(() -> s.put(OWNER, ORG, withEmail(bad)))
                    .as(bad)
                    .isInstanceOfSatisfying(BadRequestException.class, e -> assertThat(e.getCode()).isEqualTo("PAYOUT_EMAIL_REJECTED"));
        }
        // no dot: the format check refuses it first
        assertThatThrownBy(() -> s.put(OWNER, ORG, withEmail("a@localhost")))
                .isInstanceOfSatisfying(BadRequestException.class, e -> assertThat(e.getCode()).isEqualTo("VALIDATION_ERROR"));
    }

    @Test
    void realAndExampleComAddressesStayValid() {
        PayoutProfileService s = service(new TestPaymentProvider(), "");
        assertThat(s.put(OWNER, ORG, withEmail("finans.1@example.com")).status()).isEqualTo(PayoutProfile.Status.DRAFT);
        assertThat(s.put(OWNER, ORG, withEmail("a.b@sirket.com.tr")).status()).isEqualTo(PayoutProfile.Status.DRAFT);
    }

    @Test
    void invalidIdentityTaxPhoneAndAddressAre400() {
        PayoutProfileService s = service(new TestPaymentProvider(), "");
        assertThatThrownBy(() -> s.put(OWNER, ORG, ltd("10000000147", "1234567890")))
                .isInstanceOfSatisfying(BadRequestException.class, e -> assertThat(e.getCode()).isEqualTo("INVALID_IDENTITY_NUMBER"));
        assertThatThrownBy(() -> s.put(OWNER, ORG, ltd("10000000146", "1234567891")))
                .isInstanceOfSatisfying(BadRequestException.class, e -> assertThat(e.getCode()).isEqualTo("INVALID_TAX_NUMBER"));
        assertThatThrownBy(() -> s.put(OWNER, ORG, ltd("10000000146", "")))
                .isInstanceOfSatisfying(BadRequestException.class, e -> assertThat(e.getCode()).isEqualTo("INVALID_TAX_NUMBER"));
        var badPhone = new PayoutProfileDtos.PayoutProfileRequest("PERSONAL", "Ayşe Yılmaz", "Ayşe", "Yılmaz", "10000000146", null, null,
                "Moda Cad. No 1", "İstanbul", "a@b.co", "abc", null, null, null);
        assertThatThrownBy(() -> s.put(OWNER, ORG, badPhone))
                .isInstanceOfSatisfying(BadRequestException.class, e -> assertThat(e.getCode()).isEqualTo("INVALID_GSM_NUMBER"));
        var shortAddress = new PayoutProfileDtos.PayoutProfileRequest("PERSONAL", "Ayşe Yılmaz", "Ayşe", "Yılmaz", "10000000146", null, null,
                "Moda", "İstanbul", "a@b.co", "05321234567", null, null, null);
        assertThatThrownBy(() -> s.put(OWNER, ORG, shortAddress)).isInstanceOf(BadRequestException.class);
    }

    @Test
    void submitNeedsVerifiedBankAccountWithTheLegalTitle() {
        PayoutProfile p = submitted();
        p.setStatus(PayoutProfile.Status.DRAFT);
        when(profiles.findByOrganizationIdForUpdate(ORG)).thenReturn(Optional.of(p));
        PayoutProfileService s = service(new TestPaymentProvider(), "");

        assertThatThrownBy(() -> s.submit(OWNER, ORG)).isInstanceOfSatisfying(BusinessRuleException.class,
                e -> assertThat(e.getRuleCode()).isEqualTo("PAYOUT_BANK_ACCOUNT_NOT_VERIFIED"));

        when(banks.findByOrganizationId(ORG)).thenReturn(Optional.of(bank("Başka Firma A.Ş.", BankAccountStatus.VERIFIED)));
        assertThatThrownBy(() -> s.submit(OWNER, ORG)).isInstanceOfSatisfying(BusinessRuleException.class, e -> {
            assertThat(e.getRuleCode()).isEqualTo("PAYOUT_NAME_MISMATCH");
            assertThat(e.getMessage()).isEqualTo("IBAN sahibi ile yasal unvan aynı olmalı.");
        });

        when(banks.findByOrganizationId(ORG)).thenReturn(Optional.of(bank("DEMO TURİZM LTD. ŞTİ.", BankAccountStatus.VERIFIED)));
        assertThat(s.submit(OWNER, ORG).status()).isEqualTo(PayoutProfile.Status.SUBMITTED);
    }

    @Test
    void approveWithTestStoresTestSubMerchantAndActivates() {
        PayoutProfile p = submitted();
        when(banks.findByOrganizationId(ORG)).thenReturn(Optional.of(bank("Demo Turizm Ltd. Şti.", BankAccountStatus.VERIFIED)));
        PayoutProfileDtos.PayoutProfileResponse r = service(new TestPaymentProvider(), "").approve(ADMIN, "ADMIN", p.getId());
        assertThat(r.status()).isEqualTo(PayoutProfile.Status.ACTIVE);
        ArgumentCaptor<SupplierPayoutAccount> c = ArgumentCaptor.forClass(SupplierPayoutAccount.class);
        verify(accounts).saveAndFlush(c.capture());
        assertThat(c.getValue().getSubMerchantKey()).isEqualTo("TEST-SUBMERCHANT-" + ORG);
        assertThat(c.getValue().getProvider()).isEqualTo("TEST");
        assertThat(c.getValue().getStatus()).isEqualTo(PayoutAccountStatus.ACTIVE);
    }

    @Test
    void providerErrorLeavesSyncFailedWithIyzicoMessage() {
        PayoutProfile p = submitted();
        when(banks.findByOrganizationId(ORG)).thenReturn(Optional.of(bank("Demo Turizm Ltd. Şti.", BankAccountStatus.VERIFIED)));
        PaymentProvider iyzico = mock(PaymentProvider.class);
        when(iyzico.name()).thenReturn("IYZICO");
        when(iyzico.requiresPayoutAccount()).thenReturn(true);
        when(iyzico.upsertSubMerchant(any(), any())).thenThrow(ProviderException.rejected("2009", "Vergi dairesi geçersiz"));
        PayoutProfileDtos.PayoutProfileResponse r = service(iyzico, "").approve(ADMIN, "ADMIN", p.getId());
        assertThat(r.status()).isEqualTo(PayoutProfile.Status.SYNC_FAILED);
        assertThat(r.lastSyncError()).isEqualTo("iyzico: Vergi dairesi geçersiz");
        assertThat(r.subMerchantReady()).isFalse();
        verify(accounts, never()).saveAndFlush(any());
    }

    @Test
    void approveUpdatesExistingIyzicoKeyAndIgnoresTestKey() {
        PayoutProfile p = submitted();
        when(banks.findByOrganizationId(ORG)).thenReturn(Optional.of(bank("Demo Turizm Ltd. Şti.", BankAccountStatus.VERIFIED)));
        SupplierPayoutAccount test = new SupplierPayoutAccount();
        test.setOrganizationId(ORG);
        test.setProvider("TEST");
        test.setSubMerchantKey("TEST-SUBMERCHANT-x");
        test.setStatus(PayoutAccountStatus.ACTIVE);
        when(accounts.findByOrganizationId(ORG)).thenReturn(Optional.of(test));
        PaymentProvider iyzico = mock(PaymentProvider.class);
        when(iyzico.name()).thenReturn("IYZICO");
        when(iyzico.upsertSubMerchant(any(), any())).thenReturn("smk-1");
        service(iyzico, "").approve(ADMIN, "ADMIN", p.getId());
        ArgumentCaptor<PaymentProvider.SubMerchant> sm = ArgumentCaptor.forClass(PaymentProvider.SubMerchant.class);
        verify(iyzico).upsertSubMerchant(sm.capture(), eq(null));
        assertThat(sm.getValue().identityNumber()).isEqualTo("10000000146");
        assertThat(sm.getValue().iban()).isEqualTo("TR330006100519786457841326");
        assertThat(test.getSubMerchantKey()).isEqualTo("smk-1");
        assertThat(test.getProvider()).isEqualTo("IYZICO");
    }

    @Test
    void platformOrganisationIsNeverWithheld() {
        PayoutProfileDtos.PayoutProfileResponse r = service(new TestPaymentProvider(), ORG.toString())
                .put(OWNER, ORG, ltd("10000000146", "1234567890"));
        assertThat(r.withholdingStatus()).isEqualTo(PayoutProfile.Withholding.EXEMPT);
        assertThat(r.platformOrganization()).isTrue();
    }

    @Test
    void rejectNeedsAReasonAndAdmin() {
        PayoutProfile p = submitted();
        PayoutProfileService s = service(new TestPaymentProvider(), "");
        assertThatThrownBy(() -> s.reject(ADMIN, "ADMIN", p.getId(), " ")).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> s.reject(OWNER, "PARTNER", p.getId(), "Vergi levhası eksik"))
                .isInstanceOf(com.waylo.paymentservice.exception.AccessDeniedException.class);
        PayoutProfileDtos.PayoutProfileResponse r = s.reject(ADMIN, "ADMIN", p.getId(), "Vergi levhası eksik");
        assertThat(r.status()).isEqualTo(PayoutProfile.Status.REJECTED);
        assertThat(r.rejectReason()).isEqualTo("Vergi levhası eksik");
        // PERSONA-FIXES 6.1: the owners hear about it, only after the valid reject (not the two refused calls)
        verify(events, org.mockito.Mockito.times(1)).publishPartnerDecision(any(), anyString(), anyString(), any());
        verify(events).publishPartnerDecision(ORG, "PAYOUT_PROFILE", "REJECTED", "Vergi levhası eksik");
    }

    @Test
    void rejectTakesBackAnActiveProfile_andSuspendsThePayoutAccount() {
        PayoutProfile p = submitted();
        p.setStatus(PayoutProfile.Status.ACTIVE);
        SupplierPayoutAccount acc = new SupplierPayoutAccount();
        acc.setOrganizationId(ORG);
        acc.setProvider("IYZICO");
        acc.setSubMerchantKey("smk-1");
        acc.setStatus(PayoutAccountStatus.ACTIVE);
        when(accounts.findByOrganizationId(ORG)).thenReturn(Optional.of(acc));
        PayoutProfileDtos.PayoutProfileResponse r = service(new TestPaymentProvider(), "").reject(ADMIN, "ADMIN", p.getId(), "Unvan yanlış onaylandı");
        assertThat(r.status()).isEqualTo(PayoutProfile.Status.REJECTED);
        assertThat(acc.getStatus()).isEqualTo(PayoutAccountStatus.SUSPENDED);
        assertThat(acc.getSubMerchantKey()).isEqualTo("smk-1"); // a new approval reuses it
        verify(events).publishPartnerDecision(ORG, "PAYOUT_PROFILE", "REJECTED", "Unvan yanlış onaylandı");
    }

    @Test
    void approvePublishesTheDecisionButASyncFailureDoesNot() {
        PayoutProfile p = submitted();
        when(banks.findByOrganizationId(ORG)).thenReturn(Optional.of(bank("Demo Turizm Ltd. Şti.", BankAccountStatus.VERIFIED)));
        PaymentProvider iyzico = mock(PaymentProvider.class);
        when(iyzico.name()).thenReturn("IYZICO");
        when(iyzico.upsertSubMerchant(any(), any())).thenThrow(ProviderException.rejected("2009", "Vergi dairesi geçersiz"));
        service(iyzico, "").approve(ADMIN, "ADMIN", p.getId());
        verify(events, never()).publishPartnerDecision(any(), anyString(), anyString(), any());

        service(new TestPaymentProvider(), "").approve(ADMIN, "ADMIN", p.getId());
        verify(events).publishPartnerDecision(ORG, "PAYOUT_PROFILE", "APPROVED", null);
    }

    @Test
    void payableNeedsActiveKeyOfTheCurrentProvider() {
        PaymentProvider iyzico = mock(PaymentProvider.class);
        when(iyzico.name()).thenReturn("IYZICO");
        when(iyzico.requiresPayoutAccount()).thenReturn(true);
        assertThat(service(iyzico, "").payable(ORG)).isFalse();
        assertThat(service(new TestPaymentProvider(), "").payable(ORG)).isTrue();
    }
}
