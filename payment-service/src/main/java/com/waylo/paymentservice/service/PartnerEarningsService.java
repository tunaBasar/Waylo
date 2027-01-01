package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.AuthAccessClient;
import com.waylo.paymentservice.domain.EscrowItem;
import com.waylo.paymentservice.domain.EscrowStatus;
import com.waylo.paymentservice.dto.PartnerEarningsResponse;
import com.waylo.paymentservice.exception.AccessDeniedException;
import com.waylo.paymentservice.exception.AuthenticationRequiredException;
import com.waylo.paymentservice.repository.EscrowItemRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

@Service
public class PartnerEarningsService {

    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2);
    static final int DEFAULT_DAYS = 90;
    static final int MAX_DAYS = 366;

    private final EscrowItemRepository escrowRepository;
    private final AuthAccessClient authAccessClient;

    public PartnerEarningsService(EscrowItemRepository escrowRepository, AuthAccessClient authAccessClient) {
        this.escrowRepository = escrowRepository;
        this.authAccessClient = authAccessClient;
    }

    /** from/to are inclusive UTC dates on the time the amount was first held. Fails closed (503 via FeignException) if auth is down. */
    @Transactional(readOnly = true)
    public PartnerEarningsResponse earnings(UUID userId, UUID organizationId, LocalDate from, LocalDate to) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        AuthAccessClient.AccessDecision decision = authAccessClient.check(userId, organizationId, "FINANCE_READ");
        if (decision == null || !decision.allowed()) {
            throw new AccessDeniedException("Not allowed to view earnings of this organization");
        }
        if (!decision.organizationWide()) {
            // D148: escrow rows carry no hotel, so the manager of one hotel of a chain cannot get his share only
            throw new AccessDeniedException("Kazançlar işletmenin tamamı içindir, yalnız işletme sahibi görür.");
        }
        // hog 01.01.2027: default the last 90 days, at most one year per request; a chosen range up to a year stays complete
        // (the CSV of the page is built from these rows)
        LocalDate toDay = to != null ? to : LocalDate.now(ZoneOffset.UTC);
        LocalDate fromDay = from != null ? from : toDay.minusDays(DEFAULT_DAYS - 1);
        if (fromDay.isAfter(toDay) || fromDay.isBefore(toDay.minusDays(MAX_DAYS - 1))) {
            throw new com.waylo.paymentservice.exception.BadRequestException("INVALID_RANGE",
                    "Tarih aralığı en fazla " + MAX_DAYS + " gün olabilir, başlangıç bitişten sonra olamaz.");
        }
        Instant fromTs = fromDay.atStartOfDay(ZoneOffset.UTC).toInstant();
        Instant toTs = toDay.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant();
        List<EscrowItem> items = escrowRepository.findForSupplier(organizationId, fromTs, toTs);

        List<PartnerEarningsResponse.Row> rows = items.stream().map(e -> new PartnerEarningsResponse.Row(
                e.getOrderItemId(), e.getVertical(), e.getGrossAmount(), e.getCommissionAmount(), e.getSupplierAmount(),
                e.getStatus(), e.getHeldAt(), e.getReleasedAt(), e.getProviderSettledAmount(), e.getWayloPayableAmount(), effectiveWithholding(e),
                e.getCommissionRate(), e.getOrderId())).toList();
        Map<String, List<EscrowItem>> byCurrency = new TreeMap<>();
        for (EscrowItem e : items) byCurrency.computeIfAbsent(e.getCurrency().trim(), k -> new ArrayList<>()).add(e);
        List<PartnerEarningsResponse.CurrencyTotals> totals = byCurrency.entrySet().stream()
                .map(en -> new PartnerEarningsResponse.CurrencyTotals(en.getKey(), sum(en.getValue(), EscrowStatus.HELD),
                        sum(en.getValue(), EscrowStatus.RELEASED), sum(en.getValue(), EscrowStatus.REFUNDED),
                        withheld(en.getValue()))).toList();
        if (byCurrency.size() > 1) return new PartnerEarningsResponse(null, null, totals, rows);
        PartnerEarningsResponse.CurrencyTotals only = totals.isEmpty() ? null : totals.get(0);
        return new PartnerEarningsResponse(only == null ? "TRY" : only.currency(),
                new PartnerEarningsResponse.Totals(only == null ? ZERO : only.held(), only == null ? ZERO : only.released(),
                        only == null ? ZERO : only.refunded()), totals, rows);
    }

    private static BigDecimal withheld(List<EscrowItem> items) {
        return items.stream().filter(e -> e.getStatus() != EscrowStatus.REFUNDED)
                .map(PartnerEarningsService::effectiveWithholding)
                .reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add);
    }

    /** Stopaj that is or will be booked for the partner: 0 once reversed (open ticket, same-month refund). */
    static BigDecimal effectiveWithholding(EscrowItem e) {
        if (e.getWithholdingTaxAmount() == null || e.getWithholdingReversedAt() != null) return BigDecimal.ZERO.setScale(2);
        return e.getWithholdingTaxAmount();
    }

    private static BigDecimal sum(List<EscrowItem> items, EscrowStatus status) {
        // an open-ticket item is RELEASED with no payout to the partner, a TICKETING item is airline money (EscrowItemRepository.COMPANY_MONEY)
        return items.stream().filter(e -> e.getStatus() == status && !"CANCEL_OPEN_TICKET".equals(e.getSettlementReason())
                        && !"TICKETING".equals(e.getSettlementReason()))
                .map(EscrowItem::getSupplierAmount)
                .reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add);
    }
}
