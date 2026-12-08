package com.waylo.pricingservice.service;

import com.waylo.pricingservice.domain.Campaign;
import com.waylo.pricingservice.domain.DiscountType;
import com.waylo.pricingservice.domain.FundedBy;
import com.waylo.pricingservice.domain.PromoCode;
import com.waylo.pricingservice.domain.TaxRate;
import com.waylo.pricingservice.dto.CampaignRequest;
import com.waylo.pricingservice.dto.CampaignResponse;
import com.waylo.pricingservice.dto.CampaignUpdateRequest;
import com.waylo.pricingservice.dto.PromoCodeRequest;
import com.waylo.pricingservice.dto.PromoCodeResponse;
import com.waylo.pricingservice.dto.TaxRateRequest;
import com.waylo.pricingservice.dto.TaxRateResponse;
import com.waylo.pricingservice.dto.TaxRateUpdateRequest;
import com.waylo.pricingservice.exception.TaxRateConflictException;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import com.waylo.pricingservice.exception.BusinessRuleException;
import com.waylo.pricingservice.exception.ResourceNotFoundException;
import com.waylo.pricingservice.repository.CampaignRepository;
import com.waylo.pricingservice.repository.PromoCodeRepository;
import com.waylo.pricingservice.repository.TaxRateRepository;

import java.time.Clock;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

/**
 * Admin service for CRUD on campaigns, promo codes, and tax rates.
 */
public class AdminService {

    private final CampaignRepository campaignRepo;
    private final PromoCodeRepository promoCodeRepo;
    private final TaxRateRepository taxRateRepo;
    private final Clock clock;

    public AdminService(CampaignRepository campaignRepo,
                        PromoCodeRepository promoCodeRepo,
                        TaxRateRepository taxRateRepo,
                        Clock clock) {
        this.campaignRepo = campaignRepo;
        this.promoCodeRepo = promoCodeRepo;
        this.taxRateRepo = taxRateRepo;
        this.clock = clock;
    }

    // --- Campaigns ---

    public CampaignResponse createCampaign(CampaignRequest req) {
        if ("PARTNER".equals(req.fundedBy())) {
            throw new BusinessRuleException(
                    "PARTNER_FUNDING_REQUIRES_CONSENT",
                    "Admin can only create PLATFORM-funded campaigns");
        }

        Campaign campaign = new Campaign();
        campaign.setId(UUID.randomUUID());
        campaign.setName(req.name());
        campaign.setVertical(req.vertical());
        campaign.setScopeOrgId(req.scopeOrgId());
        campaign.setDiscountType(DiscountType.valueOf(req.discountType()));
        campaign.setDiscountValue(req.discountValue());
        campaign.setMinOrderAmount(req.minOrderAmount() != null ? req.minOrderAmount() : java.math.BigDecimal.ZERO);
        campaign.setStartAt(req.startAt());
        campaign.setEndAt(req.endAt());
        campaign.setMaxUsesGlobal(req.maxUsesGlobal());
        campaign.setMaxUsesPerUser(req.maxUsesPerUser());
        campaign.setFundedBy(FundedBy.valueOf(req.fundedBy()));
        campaign.setDescription(req.description());

        campaign = campaignRepo.save(campaign);
        return toCampaignResponse(campaign);
    }

    public CampaignResponse getCampaign(UUID id) {
        Campaign campaign = campaignRepo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Campaign", "id", id));
        return toCampaignResponse(campaign);
    }

    public List<CampaignResponse> listCampaigns() {
        return campaignRepo.findAll().stream()
                .map(this::toCampaignResponse)
                .toList();
    }

    public CampaignResponse updateCampaign(UUID id, CampaignUpdateRequest req) {
        Campaign campaign = campaignRepo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Campaign", "id", id));

        if (req.name() != null) {
            campaign.setName(req.name());
        }
        if (req.description() != null) {
            campaign.setDescription(req.description());
        }
        if (req.endAt() != null) {
            campaign.setEndAt(req.endAt());
            // Soft delete: if endAt is in the past, treat as soft-delete
            if (req.endAt().isBefore(LocalDateTime.now())) {
                campaign.setEndAt(LocalDateTime.now());
            }
        }

        campaign = campaignRepo.save(campaign);
        return toCampaignResponse(campaign);
    }

    public void deleteCampaign(UUID id) {
        Campaign campaign = campaignRepo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Campaign", "id", id));
        // Soft delete: set endAt to now instead of hard delete
        campaign.setEndAt(LocalDateTime.now());
        campaignRepo.save(campaign);
    }

    // --- Promo Codes ---

    public List<PromoCodeResponse> createPromoCodes(PromoCodeRequest req) {
        // Verify campaign exists
        campaignRepo.findById(req.campaignId())
                .orElseThrow(() -> new ResourceNotFoundException("Campaign", "id", req.campaignId()));

        List<PromoCode> promoCodes = req.codes().stream().map(item -> {
            PromoCode pc = new PromoCode();
            pc.setId(UUID.randomUUID());
            pc.setCode(item.code().toUpperCase());
            pc.setMaxUsesTotal(item.maxUsesTotal());
            pc.setUsesCount(0);
            pc.setValidFrom(item.validFrom());
            pc.setValidUntil(item.validUntil());

            // Load campaign eagerly via repo to set the relationship
            Campaign campaign = campaignRepo.findById(req.campaignId())
                    .orElseThrow(() -> new ResourceNotFoundException("Campaign", "id", req.campaignId()));
            pc.setCampaign(campaign);

            return pc;
        }).toList();

        promoCodes = promoCodeRepo.saveAll(promoCodes);

        return promoCodes.stream().map(pc -> new PromoCodeResponse(
                pc.getId(),
                pc.getCampaign().getId(),
                pc.getCode(),
                pc.getMaxUsesTotal(),
                pc.getUsesCount(),
                pc.getValidFrom(),
                pc.getValidUntil()
        )).toList();
    }

    public List<PromoCodeResponse> listPromoCodes(UUID campaignId) {
        Campaign campaign = campaignRepo.findById(campaignId)
                .orElseThrow(() -> new ResourceNotFoundException("Campaign", "id", campaignId));

        return promoCodeRepo.findByCampaignId(campaignId).stream()
                .map(pc -> new PromoCodeResponse(
                        pc.getId(),
                        pc.getCampaign().getId(),
                        pc.getCode(),
                        pc.getMaxUsesTotal(),
                        pc.getUsesCount(),
                        pc.getValidFrom(),
                        pc.getValidUntil()))
                .toList();
    }

    public void deletePromoCode(UUID id) {
        if (!promoCodeRepo.existsById(id)) {
            throw new ResourceNotFoundException("PromoCode", "id", id);
        }
        promoCodeRepo.deleteById(id);
    }

    // --- Tax Rates ---

    public TaxRateResponse createTaxRate(TaxRateRequest req) {
        String vertical = req.vertical() == null ? null : req.vertical().trim().toUpperCase(java.util.Locale.ROOT);
        if (!List.of("HOTEL", "CAR", "FLIGHT", "BUS").contains(vertical)) {
            throw new BusinessRuleException("TAX_RATE_INVALID", "vertical must be HOTEL, CAR, FLIGHT or BUS");
        }
        if (!TaxCalculator.TYPES.contains(req.taxType())) {
            throw new BusinessRuleException("TAX_RATE_INVALID", "taxType must be KDV or KONAKLAMA_VERGISI");
        }
        if (!Boolean.TRUE.equals(req.inclusive())) {
            throw new BusinessRuleException("TAX_RATE_INVALID", "Consumer prices are tax inclusive: inclusive must be true");
        }
        List<TaxRate> sameKind = sameScope(taxRateRepo.findByVerticalAndTaxType(vertical, req.taxType()), req.scopeOrgId());
        if (sameKind.stream().anyMatch(r -> r.getValidFrom().equals(req.validFrom()))) {
            throw new TaxRateConflictException("TAX_RATE_DUPLICATE", "Bu başlangıç tarihi için zaten bir oran var.");
        }
        // The first row of a kind (first setup, seeding) may start in the past; afterwards today or later only.
        if (!sameKind.isEmpty() && req.validFrom().toLocalDate().isBefore(nowIstanbul().toLocalDate())) {
            throw new TaxRateConflictException("TAX_RATE_BACKDATED", "Geçmişe dönük oran eklenemez.");
        }
        TaxRate taxRate = new TaxRate();
        taxRate.setId(UUID.randomUUID());
        taxRate.setVertical(vertical);
        taxRate.setScopeOrgId(req.scopeOrgId());
        taxRate.setTaxType(req.taxType());
        taxRate.setRate(req.rate());
        taxRate.setInclusive(true);
        taxRate.setValidFrom(req.validFrom());
        taxRate.setNote(req.note());
        taxRate.setCreatedBy(actor());
        taxRate.setUpdatedBy(actor());

        taxRate = taxRateRepo.save(taxRate);
        return toTaxRateResponse(taxRate);
    }

    /** Only a row that has not started yet can change (TAX-ADMIN-CONTRACT.md 1.2). */
    public TaxRateResponse updateTaxRate(UUID id, TaxRateUpdateRequest req) {
        TaxRate taxRate = taxRateRepo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("TaxRate", "id", id));
        requireNotInEffect(taxRate);
        if (req.validFrom() != null && !req.validFrom().equals(taxRate.getValidFrom())) {
            if (req.validFrom().toLocalDate().isBefore(nowIstanbul().toLocalDate())) {
                throw new TaxRateConflictException("TAX_RATE_BACKDATED", "Geçmişe dönük oran eklenemez.");
            }
            boolean taken = sameScope(taxRateRepo.findByVerticalAndTaxType(taxRate.getVertical(), taxRate.getTaxType()),
                    taxRate.getScopeOrgId()).stream()
                    .anyMatch(r -> !r.getId().equals(id) && r.getValidFrom().equals(req.validFrom()));
            if (taken) {
                throw new TaxRateConflictException("TAX_RATE_DUPLICATE", "Bu başlangıç tarihi için zaten bir oran var.");
            }
            taxRate.setValidFrom(req.validFrom());
        }
        if (req.rate() != null) taxRate.setRate(req.rate());
        if (req.note() != null) taxRate.setNote(req.note());
        taxRate.setUpdatedBy(actor());
        taxRate.setUpdatedAt(java.time.Instant.now(clock));
        return toTaxRateResponse(taxRateRepo.save(taxRate));
    }

    public List<TaxRateResponse> listTaxRates() {
        return taxRateRepo.findAll().stream()
                .map(this::toTaxRateResponse)
                .toList();
    }

    public TaxRateResponse getTaxRate(UUID id) {
        TaxRate taxRate = taxRateRepo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("TaxRate", "id", id));
        return toTaxRateResponse(taxRate);
    }

    public void deleteTaxRate(UUID id) {
        TaxRate taxRate = taxRateRepo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("TaxRate", "id", id));
        requireNotInEffect(taxRate);
        taxRateRepo.deleteById(id);
    }

    private LocalDateTime nowIstanbul() {
        return LocalDateTime.now(clock.withZone(ZoneId.of("Europe/Istanbul")));
    }

    private void requireNotInEffect(TaxRate t) {
        if (!t.getValidFrom().isAfter(nowIstanbul())) {
            throw new TaxRateConflictException("TAX_RATE_IN_EFFECT",
                    "Yürürlüğe girmiş bir oran değiştirilemez. Yeni tarihli bir oran ekleyin.");
        }
    }

    private static List<TaxRate> sameScope(List<TaxRate> rows, UUID scopeOrgId) {
        return rows.stream().filter(r -> java.util.Objects.equals(r.getScopeOrgId(), scopeOrgId)).toList();
    }

    /** Admin user id from the gateway header, null outside a web request. */
    private static String actor() {
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes a) {
            String id = a.getRequest().getHeader("X-User-Id");
            return id == null || id.isBlank() ? null : id;
        }
        return null;
    }

    // -- private helpers --

    private CampaignResponse toCampaignResponse(Campaign c) {
        return new CampaignResponse(
                c.getId(),
                c.getName(),
                c.getVertical(),
                c.getScopeOrgId(),
                c.getDiscountType() != null ? c.getDiscountType().name() : null,
                c.getDiscountValue(),
                c.getMinOrderAmount(),
                c.getStartAt(),
                c.getEndAt(),
                c.getMaxUsesGlobal(),
                c.getMaxUsesPerUser(),
                c.getFundedBy() != null ? c.getFundedBy().name() : null,
                c.getDescription(),
                c.getCreatedAt(),
                c.getUpdatedAt()
        );
    }

    private TaxRateResponse toTaxRateResponse(TaxRate t) {
        return new TaxRateResponse(
                t.getId(),
                t.getVertical(),
                t.getScopeOrgId(),
                t.getTaxType(),
                t.getRate(),
                t.getInclusive(),
                t.getValidFrom(),
                t.getNote(),
                t.getCreatedBy(),
                t.getCreatedAt(),
                t.getUpdatedBy(),
                t.getUpdatedAt(),
                !t.getValidFrom().isAfter(nowIstanbul())
        );
    }
}
