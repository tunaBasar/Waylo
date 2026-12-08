package com.waylo.paymentservice.dto;

import com.waylo.paymentservice.domain.BankAccountStatus;
import com.waylo.paymentservice.domain.PayoutProfile;

import java.time.Instant;
import java.util.UUID;

/**
 * "Ödeme alma bilgileri" (IYZICO-CONTRACT.md 2.3, 2.4). identityNumber and taxNumber are write-only: responses carry the
 * last four digits only. The request toString never prints them.
 */
public final class PayoutProfileDtos {

    private PayoutProfileDtos() {}

    public record PayoutProfileRequest(String legalForm, String legalTitle, String contactFirstName, String contactLastName,
                                       String identityNumber, String taxOffice, String taxNumber, String address, String city,
                                       String email, String gsmNumber, String withholdingStatus, String exemptionReason,
                                       UUID exemptionDocumentId) {
        @Override
        public String toString() {
            return "PayoutProfileRequest[legalForm=" + legalForm + "]";
        }
    }

    public record BankAccountSummary(String accountHolderName, String ibanMasked, BankAccountStatus status) {}

    /** subMerchantReady = an ACTIVE provider sub-merchant exists, so items of this organisation can be paid (2.6). */
    public record PayoutProfileResponse(UUID id, UUID organizationId, PayoutProfile.LegalForm legalForm, String legalTitle,
                                        String contactFirstName, String contactLastName, String identityLast4,
                                        String taxOffice, String taxNumberLast4, String address, String city, String email,
                                        String gsmNumber, PayoutProfile.Withholding withholdingStatus, String exemptionReason,
                                        UUID exemptionDocumentId, PayoutProfile.Status status, String rejectReason,
                                        String lastSyncError, boolean platformOrganization, boolean subMerchantReady,
                                        BankAccountSummary bankAccount, long version, Instant updatedAt) {}

    public record RejectRequest(String reason) {}

    /** 2.6: ACTIVE organisations that cannot take payments yet ("Ödeme alamıyor"). */
    public record PayoutReadiness(UUID organizationId, boolean payable, PayoutProfile.Status profileStatus) {}
}
