package com.waylo.paymentservice.service;

import com.waylo.paymentservice.domain.BankAccountStatus;
import com.waylo.paymentservice.domain.PartnerBankAccount;
import com.waylo.paymentservice.domain.PayoutAccountStatus;
import com.waylo.paymentservice.domain.PayoutProfile;
import com.waylo.paymentservice.domain.SupplierPayoutAccount;
import com.waylo.paymentservice.dto.PayoutProfileDtos;
import com.waylo.paymentservice.exception.BadRequestException;
import com.waylo.paymentservice.exception.BusinessRuleException;
import com.waylo.paymentservice.exception.ConflictException;
import com.waylo.paymentservice.exception.ResourceNotFoundException;
import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.provider.ProviderException;
import com.waylo.paymentservice.repository.PartnerBankAccountRepository;
import com.waylo.paymentservice.repository.PayoutProfileRepository;
import com.waylo.paymentservice.repository.SupplierPayoutAccountRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * "Ödeme alma bilgileri" and the provider sub-merchant (IYZICO-CONTRACT.md 2). Owner writes, owner and manager read
 * (FINANCE_READ), admin approves (sub-merchant create/update) or rejects. TCKN, VKN and IBAN are decrypted only to build
 * the provider request and are never logged or returned.
 */
@Service
public class PayoutProfileService {

    private static final Logger log = LoggerFactory.getLogger(PayoutProfileService.class);
    static final String NAME_MISMATCH_TEXT = "IBAN sahibi ile yasal unvan aynı olmalı.";

    private final PayoutAccess access;
    private final PayoutProfileRepository profiles;
    private final PartnerBankAccountRepository bankAccounts;
    private final SupplierPayoutAccountRepository payoutAccounts;
    private final IbanCrypto crypto;
    private final PaymentProvider provider;
    private final Set<UUID> platformOrganizations;
    private final Clock clock;
    private final com.waylo.paymentservice.event.PaymentEventPublisher events;

    public PayoutProfileService(PayoutAccess access, PayoutProfileRepository profiles, PartnerBankAccountRepository bankAccounts,
                                SupplierPayoutAccountRepository payoutAccounts, IbanCrypto crypto, PaymentProvider provider,
                                @Value("${waylo.payments.platform-organization-ids:}") String platformOrganizationIds,
                                Clock clock, com.waylo.paymentservice.event.PaymentEventPublisher events) {
        this.events = events;
        this.access = access;
        this.profiles = profiles;
        this.bankAccounts = bankAccounts;
        this.payoutAccounts = payoutAccounts;
        this.crypto = crypto;
        this.provider = provider;
        this.platformOrganizations = parseIds(platformOrganizationIds);
        this.clock = clock;
    }

    static Set<UUID> parseIds(String csv) {
        if (csv == null || csv.isBlank()) return Set.of();
        return Arrays.stream(csv.split(",")).map(String::trim).filter(s -> !s.isEmpty()).map(UUID::fromString)
                .collect(Collectors.toUnmodifiableSet());
    }

    public boolean isPlatformOrganization(UUID organizationId) {
        return platformOrganizations.contains(organizationId);
    }

    // ------------------------------------------------------------------ partner

    /** y8/D137: no profile yet is an empty answer (200, data null), not a 404. */
    @Transactional(readOnly = true)
    public PayoutProfileDtos.PayoutProfileResponse get(UUID userId, UUID organizationId) {
        access.requireRead(userId, organizationId);
        return profiles.findByOrganizationId(organizationId).map(this::toResponse).orElse(null);
    }

    /** Creates or edits; any edit goes back to DRAFT and needs a new submit and review (2.4). */
    @Transactional
    public PayoutProfileDtos.PayoutProfileResponse put(UUID userId, UUID organizationId, PayoutProfileDtos.PayoutProfileRequest r) {
        access.requireOwner(userId, organizationId);
        PayoutProfile p = write(userId, organizationId, r, false);
        p.setStatus(PayoutProfile.Status.DRAFT);
        return toResponse(profiles.saveAndFlush(p));
    }

    @Transactional
    public PayoutProfileDtos.PayoutProfileResponse submit(UUID userId, UUID organizationId) {
        access.requireOwner(userId, organizationId);
        PayoutProfile p = profiles.findByOrganizationIdForUpdate(organizationId)
                .orElseThrow(() -> new ResourceNotFoundException("PayoutProfile", "organizationId", organizationId));
        if (p.getStatus() != PayoutProfile.Status.DRAFT && p.getStatus() != PayoutProfile.Status.REJECTED) {
            throw new ConflictException("INVALID_STATE_TRANSITION", "Payout profile is " + p.getStatus(),
                    Map.of("from", p.getStatus().name(), "to", PayoutProfile.Status.SUBMITTED.name()));
        }
        requireBankAccountMatches(p);
        p.setStatus(PayoutProfile.Status.SUBMITTED);
        p.setRejectReason(null);
        p.setUpdatedBy(userId);
        p.setUpdatedAt(Instant.now(clock));
        return toResponse(profiles.saveAndFlush(p));
    }

    // ------------------------------------------------------------------ admin

    @Transactional(readOnly = true)
    public List<PayoutProfileDtos.PayoutProfileResponse> adminList(UUID adminId, String role, PayoutProfile.Status status, int size) {
        PayoutAccess.requireAdmin(adminId, role);
        PayoutProfile.Status s = status == null ? PayoutProfile.Status.SUBMITTED : status;
        return profiles.findByStatusOrderByUpdatedAtAsc(s, PageRequest.of(0, Math.min(Math.max(size, 1), 100))).stream()
                .map(this::toResponse).toList();
    }

    @Transactional(readOnly = true)
    public PayoutProfileDtos.PayoutProfileResponse adminGet(UUID adminId, String role, UUID organizationId) {
        PayoutAccess.requireAdmin(adminId, role);
        return toResponse(find(organizationId));
    }

    /**
     * 2.5: an admin fills the profile of a platform organisation (Waylo's own sub-merchant) and of an EXEMPT partner (9).
     * Lands in SUBMITTED, approval stays a separate step.
     */
    @Transactional
    public PayoutProfileDtos.PayoutProfileResponse adminPut(UUID adminId, String role, UUID organizationId,
                                                            PayoutProfileDtos.PayoutProfileRequest r) {
        PayoutAccess.requireAdmin(adminId, role);
        PayoutProfile p = write(adminId, organizationId, r, true);
        requireBankAccountMatches(p);
        p.setStatus(PayoutProfile.Status.SUBMITTED);
        p.setRejectReason(null);
        return toResponse(profiles.saveAndFlush(p));
    }

    /**
     * "Onayla": SUBMITTED (or SYNC_FAILED, the retry button) -> provider sub-merchant create or update -> ACTIVE and an
     * ACTIVE supplier_payout_accounts row. A provider error leaves SYNC_FAILED with "iyzico: {errorMessage}"; no exception.
     */
    @Transactional
    public PayoutProfileDtos.PayoutProfileResponse approve(UUID adminId, String role, UUID profileId) {
        PayoutAccess.requireAdmin(adminId, role);
        PayoutProfile p = lock(profileId);
        if (p.getStatus() != PayoutProfile.Status.SUBMITTED && p.getStatus() != PayoutProfile.Status.SYNC_FAILED) {
            throw new ConflictException("INVALID_STATE_TRANSITION", "Payout profile is " + p.getStatus(),
                    Map.of("from", p.getStatus().name(), "to", PayoutProfile.Status.ACTIVE.name()));
        }
        PartnerBankAccount bank = requireBankAccountMatches(p);
        Instant now = Instant.now(clock);
        p.setReviewedBy(adminId);
        p.setReviewedAt(now);
        p.setUpdatedAt(now);
        SupplierPayoutAccount account = payoutAccounts.findByOrganizationId(p.getOrganizationId()).orElse(null);
        String existingKey = account != null && provider.name().equals(account.getProvider()) ? account.getSubMerchantKey() : null;
        String key;
        try {
            key = provider.upsertSubMerchant(subMerchant(p, bank), existingKey);
        } catch (ProviderException e) {
            p.setStatus(PayoutProfile.Status.SYNC_FAILED);
            p.setLastSyncError(truncate("iyzico: " + (e.unavailable() ? "servise ulaşılamadı" : e.getMessage()), 500));
            log.warn("Sub-merchant sync failed for organization {} code={}", p.getOrganizationId(), e.getCode());
            return toResponse(profiles.saveAndFlush(p));
        }
        if (account == null) {
            account = new SupplierPayoutAccount();
            account.setId(UUID.randomUUID());
            account.setOrganizationId(p.getOrganizationId());
        }
        account.setProvider(provider.name());
        account.setSubMerchantKey(key);
        account.setStatus(PayoutAccountStatus.ACTIVE);
        payoutAccounts.saveAndFlush(account);
        p.setStatus(PayoutProfile.Status.ACTIVE);
        p.setLastSyncError(null);
        p.setRejectReason(null);
        log.info("Sub-merchant ready for organization {} provider {}", p.getOrganizationId(), provider.name());
        events.publishPartnerDecision(p.getOrganizationId(), "PAYOUT_PROFILE", "APPROVED", null);
        return toResponse(profiles.saveAndFlush(p));
    }

    @Transactional
    public PayoutProfileDtos.PayoutProfileResponse reject(UUID adminId, String role, UUID profileId, String reason) {
        PayoutAccess.requireAdmin(adminId, role);
        String why = reason == null ? "" : reason.trim();
        if (why.length() < 5 || why.length() > 500) throw new BadRequestException("VALIDATION_ERROR", "reason is required (5..500 chars)");
        PayoutProfile p = lock(profileId);
        if (p.getStatus() != PayoutProfile.Status.SUBMITTED && p.getStatus() != PayoutProfile.Status.SYNC_FAILED
                && p.getStatus() != PayoutProfile.Status.ACTIVE) {
            throw new ConflictException("INVALID_STATE_TRANSITION", "Payout profile is " + p.getStatus(),
                    Map.of("from", p.getStatus().name(), "to", PayoutProfile.Status.REJECTED.name()));
        }
        if (p.getStatus() == PayoutProfile.Status.ACTIVE) {
            // taking back a wrong approval: the sub-merchant stays registered at the provider (a new approval reuses its
            // key), the account is SUSPENDED so no new payment is split to it (requireActivePayoutAccount)
            payoutAccounts.findByOrganizationId(p.getOrganizationId()).ifPresent(acc -> {
                acc.setStatus(PayoutAccountStatus.SUSPENDED);
                payoutAccounts.saveAndFlush(acc);
            });
        }
        Instant now = Instant.now(clock);
        p.setStatus(PayoutProfile.Status.REJECTED);
        p.setRejectReason(why);
        p.setReviewedBy(adminId);
        p.setReviewedAt(now);
        p.setUpdatedAt(now);
        events.publishPartnerDecision(p.getOrganizationId(), "PAYOUT_PROFILE", "REJECTED", why);
        return toResponse(profiles.saveAndFlush(p));
    }

    /** 2.6 admin organisations list: payable = the provider needs no sub-merchant or an ACTIVE one exists. */
    @Transactional(readOnly = true)
    public List<PayoutProfileDtos.PayoutReadiness> readiness(UUID adminId, String role, List<UUID> organizationIds) {
        PayoutAccess.requireAdmin(adminId, role);
        List<PayoutProfileDtos.PayoutReadiness> out = new ArrayList<>();
        for (UUID org : organizationIds == null ? List.<UUID>of() : organizationIds.stream().distinct().limit(500).toList()) {
            PayoutProfile.Status s = profiles.findByOrganizationId(org).map(PayoutProfile::getStatus).orElse(null);
            out.add(new PayoutProfileDtos.PayoutReadiness(org, payable(org), s));
        }
        return out;
    }

    /** Payment-side check (2.6). */
    public boolean payable(UUID organizationId) {
        if (!provider.requiresPayoutAccount()) return true;
        return payoutAccounts.findByOrganizationId(organizationId)
                .filter(a -> a.getStatus() == PayoutAccountStatus.ACTIVE && provider.name().equals(a.getProvider()))
                .isPresent();
    }

    // ------------------------------------------------------------------ internals

    private PayoutProfile write(UUID actor, UUID organizationId, PayoutProfileDtos.PayoutProfileRequest r, boolean admin) {
        if (r == null) throw new BadRequestException("VALIDATION_ERROR", "Request body is required");
        Instant now = Instant.now(clock);
        PayoutProfile p = profiles.findByOrganizationIdForUpdate(organizationId).orElse(null);
        boolean created = p == null;
        if (created) {
            p = new PayoutProfile();
            p.setId(UUID.randomUUID());
            p.setOrganizationId(organizationId);
            p.setCreatedBy(actor);
            p.setCreatedAt(now);
            p.setWithholdingStatus(PayoutProfile.Withholding.WITHHOLD);
        }
        PayoutProfile.LegalForm form = parseForm(r.legalForm());
        String title = required(r.legalTitle(), "legalTitle", 2, 200);
        String first = required(r.contactFirstName(), "contactFirstName", 1, 100);
        String last = required(r.contactLastName(), "contactLastName", 1, 100);
        String address = r.address() == null ? null : r.address().trim();
        if (!PayoutProfileRules.validAddress(address)) throw new BadRequestException("VALIDATION_ERROR", "address must be 5..255 characters");
        String city = required(r.city(), "city", 2, 100);
        String email = required(r.email(), "email", 3, 200);
        if (!email.matches("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")) throw new BadRequestException("VALIDATION_ERROR", "email is not valid");
        if (!PayoutProfileRules.acceptableEmail(email)) throw new BadRequestException("PAYOUT_EMAIL_REJECTED", "email must use a real domain and no '+' in the local part");
        String gsm = PayoutProfileRules.normalizeGsm(r.gsmNumber());
        if (gsm == null) throw new BadRequestException("INVALID_GSM_NUMBER", "gsmNumber must be a mobile number (E.164, +90 default)");

        String identity = r.identityNumber() == null ? "" : r.identityNumber().trim();
        if (identity.isEmpty()) {
            if (created) throw new BadRequestException("INVALID_IDENTITY_NUMBER", "identityNumber (TCKN) is required");
        } else {
            if (!PayoutProfileRules.validTckn(identity)) throw new BadRequestException("INVALID_IDENTITY_NUMBER", "identityNumber is not a valid TCKN");
            p.setIdentityCiphertext(crypto.encrypt(identity));
            p.setIdentityLast4(identity.substring(identity.length() - 4));
        }
        String taxNumber = r.taxNumber() == null ? "" : r.taxNumber().trim();
        if (!taxNumber.isEmpty()) {
            if (!PayoutProfileRules.validVkn(taxNumber)) throw new BadRequestException("INVALID_TAX_NUMBER", "taxNumber is not a valid VKN");
            p.setTaxNumberCiphertext(crypto.encrypt(taxNumber));
            p.setTaxNumberLast4(taxNumber.substring(6));
        }
        String taxOffice = r.taxOffice() == null || r.taxOffice().isBlank() ? null : r.taxOffice().trim();
        if (form != PayoutProfile.LegalForm.PERSONAL && taxOffice == null) {
            throw new BadRequestException("VALIDATION_ERROR", "taxOffice is required for companies");
        }
        if (form == PayoutProfile.LegalForm.LIMITED_OR_JOINT_STOCK_COMPANY && p.getTaxNumberCiphertext() == null) {
            throw new BadRequestException("INVALID_TAX_NUMBER", "taxNumber (VKN) is required for limited and joint stock companies");
        }
        p.setLegalForm(form);
        p.setLegalTitle(title);
        p.setContactFirstName(first);
        p.setContactLastName(last);
        p.setTaxOffice(form == PayoutProfile.LegalForm.PERSONAL ? null : taxOffice);
        p.setAddress(address);
        p.setCity(city);
        p.setEmail(email);
        p.setGsmNumber(gsm);
        if (isPlatformOrganization(organizationId)) {
            // 2.5: Waylo itself is never withheld (9)
            p.setWithholdingStatus(PayoutProfile.Withholding.EXEMPT);
            p.setExemptionReason("Waylo platform organizasyonu");
        } else if (admin && r.withholdingStatus() != null) {
            PayoutProfile.Withholding w = parseWithholding(r.withholdingStatus());
            if (w == PayoutProfile.Withholding.EXEMPT && (r.exemptionReason() == null || r.exemptionReason().isBlank())) {
                throw new BadRequestException("VALIDATION_ERROR", "exemptionReason is required for EXEMPT");
            }
            p.setWithholdingStatus(w);
            p.setExemptionReason(w == PayoutProfile.Withholding.EXEMPT ? truncate(r.exemptionReason().trim(), 500) : null);
            p.setExemptionDocumentId(w == PayoutProfile.Withholding.EXEMPT ? r.exemptionDocumentId() : null);
        }
        p.setLastSyncError(null);
        p.setUpdatedBy(actor);
        p.setUpdatedAt(now);
        return p;
    }

    /** 2.2: the bank account must be VERIFIED and its holder must be the legal title (companies) or the contact (PERSONAL). */
    private PartnerBankAccount requireBankAccountMatches(PayoutProfile p) {
        PartnerBankAccount bank = bankAccounts.findByOrganizationId(p.getOrganizationId())
                .filter(b -> b.getStatus() == BankAccountStatus.VERIFIED)
                .orElseThrow(() -> new BusinessRuleException("PAYOUT_BANK_ACCOUNT_NOT_VERIFIED",
                        "Ödeme alma bilgileri için onaylı bir banka hesabı gerekiyor."));
        String expected = p.getLegalForm() == PayoutProfile.LegalForm.PERSONAL
                ? p.getContactFirstName() + " " + p.getContactLastName()
                : p.getLegalTitle();
        if (!PayoutProfileRules.sameName(bank.getAccountHolderName(), expected)) {
            throw new BusinessRuleException("PAYOUT_NAME_MISMATCH", NAME_MISMATCH_TEXT);
        }
        return bank;
    }

    private PaymentProvider.SubMerchant subMerchant(PayoutProfile p, PartnerBankAccount bank) {
        return new PaymentProvider.SubMerchant(p.getOrganizationId(), p.getLegalForm().name(), p.getLegalTitle(),
                p.getContactFirstName(), p.getContactLastName(), crypto.decrypt(p.getIdentityCiphertext()), p.getTaxOffice(),
                p.getTaxNumberCiphertext() == null ? null : crypto.decrypt(p.getTaxNumberCiphertext()),
                p.getAddress() + ", " + p.getCity(), p.getEmail(), p.getGsmNumber(), crypto.decrypt(bank.getIbanCiphertext()));
    }

    private PayoutProfile find(UUID organizationId) {
        return profiles.findByOrganizationId(organizationId)
                .orElseThrow(() -> new ResourceNotFoundException("PayoutProfile", "organizationId", organizationId));
    }

    private PayoutProfile lock(UUID profileId) {
        return profiles.findByIdForUpdate(profileId).orElseThrow(() -> new ResourceNotFoundException("PayoutProfile", "id", profileId));
    }

    PayoutProfileDtos.PayoutProfileResponse toResponse(PayoutProfile p) {
        PayoutProfileDtos.BankAccountSummary bank = bankAccounts.findByOrganizationId(p.getOrganizationId())
                .filter(b -> b.getStatus() != BankAccountStatus.DISABLED)
                .map(b -> new PayoutProfileDtos.BankAccountSummary(b.getAccountHolderName(), IbanMask.mask(b.getIbanLast4()), b.getStatus()))
                .orElse(null);
        return new PayoutProfileDtos.PayoutProfileResponse(p.getId(), p.getOrganizationId(), p.getLegalForm(), p.getLegalTitle(),
                p.getContactFirstName(), p.getContactLastName(), p.getIdentityLast4(), p.getTaxOffice(), p.getTaxNumberLast4(),
                p.getAddress(), p.getCity(), p.getEmail(), p.getGsmNumber(), p.getWithholdingStatus(), p.getExemptionReason(),
                p.getExemptionDocumentId(), p.getStatus(), p.getRejectReason(), p.getLastSyncError(),
                isPlatformOrganization(p.getOrganizationId()), payable(p.getOrganizationId()), bank,
                p.getVersion() == null ? 0L : p.getVersion(), p.getUpdatedAt());
    }

    private static PayoutProfile.LegalForm parseForm(String value) {
        try {
            return PayoutProfile.LegalForm.valueOf(value == null ? "" : value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new BadRequestException("VALIDATION_ERROR", "legalForm must be PERSONAL, PRIVATE_COMPANY or LIMITED_OR_JOINT_STOCK_COMPANY");
        }
    }

    private static PayoutProfile.Withholding parseWithholding(String value) {
        try {
            return PayoutProfile.Withholding.valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new BadRequestException("VALIDATION_ERROR", "withholdingStatus must be WITHHOLD or EXEMPT");
        }
    }

    private static String required(String value, String field, int min, int max) {
        String v = value == null ? "" : value.trim();
        if (v.length() < min || v.length() > max) {
            throw new BadRequestException("VALIDATION_ERROR", field + " must be " + min + ".." + max + " characters");
        }
        return v;
    }

    private static String truncate(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max);
    }
}
