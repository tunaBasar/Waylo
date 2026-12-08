package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.domain.OrganizationSettings;
import com.waylo.busservice.dto.BusDtos.CompanySettings;
import com.waylo.busservice.exception.BusinessRuleException;
import com.waylo.busservice.repository.OrganizationSettingsRepository;
import org.junit.jupiter.api.Test;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** BUS-COMPLIANCE-CONTRACT.md 4 and 10.2 (d): the company's seat rule and the carrier address for the e-ticket. */
class CompanySettingsServiceTest {

    private final AuthGateway auth = mock(AuthGateway.class);
    private final OrganizationSettingsRepository repo = mock(OrganizationSettingsRepository.class);
    private final CompanySettingsService service = new CompanySettingsService(auth, repo);
    private final UUID user = UUID.randomUUID();
    private final UUID org = UUID.randomUUID();

    private OrganizationSettings existing(String address) {
        OrganizationSettings s = new OrganizationSettings();
        s.organizationId = org;
        s.allowMixedGenderNeighbours = true;
        s.address = address;
        when(repo.findById(org)).thenReturn(Optional.of(s));
        return s;
    }

    @Test
    void getReturnsTheSavedAddress() {
        when(repo.allowsMixedNeighbours(org)).thenReturn(true);
        when(repo.addressOf(org)).thenReturn("Esenler Otogar\u0131 No: 12, \u0130stanbul");
        CompanySettings s = service.get(user, org);
        assertThat(s.allowMixedGenderNeighbours()).isTrue();
        assertThat(s.address()).isEqualTo("Esenler Otogar\u0131 No: 12, \u0130stanbul");
        verify(auth).requireBusManager(user, org);
    }

    @Test
    void updateStoresATrimmedAddress_onANewRow() {
        when(repo.findById(org)).thenReturn(Optional.empty());
        CompanySettings s = service.update(user, org, new CompanySettings(false, "  Bah\u00e7elievler Mah. 5. Sok. No: 3, \u0130stanbul  "));
        assertThat(s.address()).isEqualTo("Bah\u00e7elievler Mah. 5. Sok. No: 3, \u0130stanbul");
        verify(auth).requireBusManager(user, org);
        verify(repo).save(any(OrganizationSettings.class));
    }

    @Test
    void anOldClientWithoutAddressLeavesTheAddressAlone() {
        OrganizationSettings s = existing("Eski adres");
        CompanySettings out = service.update(user, org, new CompanySettings(false, null));
        assertThat(s.allowMixedGenderNeighbours).isFalse();
        assertThat(s.address).isEqualTo("Eski adres");
        assertThat(out.address()).isEqualTo("Eski adres");
    }

    @Test
    void anEmptyAddressClearsIt() {
        OrganizationSettings s = existing("Eski adres");
        CompanySettings out = service.update(user, org, new CompanySettings(true, "   "));
        assertThat(s.address).isNull();
        assertThat(out.address()).isNull();
    }

    @Test
    void anAddressOverFiveHundredCharactersIsRefused() {
        existing(null);
        assertThatThrownBy(() -> service.update(user, org, new CompanySettings(true, "a".repeat(501))))
                .isInstanceOf(BusinessRuleException.class);
        verify(repo, never()).save(any());
        service.update(user, org, new CompanySettings(true, "a".repeat(500)));
        verify(repo).save(any(OrganizationSettings.class));
    }
}
