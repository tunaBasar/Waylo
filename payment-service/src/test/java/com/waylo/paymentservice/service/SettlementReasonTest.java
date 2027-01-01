package com.waylo.paymentservice.service;

import com.waylo.paymentservice.domain.SettlementReason;
import com.waylo.paymentservice.exception.BusinessRuleException;
import com.waylo.paymentservice.repository.EscrowItemRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.time.Clock;
import java.util.Arrays;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * D136 (Okan 01.01.2027): the live flight seller could withdraw 344.163,35 TL of airline money (TICKETING). Every settlement
 * reason is decided by a person in {@link SettlementReason}; this walks each one against the real balance query on
 * PostgreSQL, checks the enum against the database constraint, and guards approval, payment and the balance check.
 */
class SettlementReasonTest extends PayoutDbSupport {

    @ParameterizedTest
    @EnumSource(SettlementReason.class)
    void everyReason_isWithdrawableExactlyWhenTheEnumSaysSo(SettlementReason reason) {
        Org o = newOrg();
        releasedWithReason(o.id, "1000.00", "100.00", reason.name());
        assertThat(payable(o.id, "TRY"))
                .as("%s: companyMayWithdraw=%s", reason, reason.companyMayWithdraw())
                .isEqualByComparingTo(reason.companyMayWithdraw() ? "900.00" : "0.00");
    }

    @Test
    void theEnumHoldsExactlyTheValuesTheDatabaseAllows() {
        String def = jdbc.queryForObject("select pg_get_constraintdef(oid) from pg_constraint where conname = 'chk_escrow_settlement_reason'", String.class);
        Set<String> db = new TreeSet<>();
        Matcher m = Pattern.compile("'([A-Z_]+)'").matcher(def);
        while (m.find()) db.add(m.group(1));
        Set<String> decided = new TreeSet<>(Arrays.stream(SettlementReason.values()).map(Enum::name).toList());
        assertThat(decided).as("a new settlement reason needs a decision in SettlementReason").isEqualTo(db);
    }

    @Test
    void aRequestOpenedBeforeTheFix_isRefusedAtApprovalAndAtPayment() {
        Org o = newOrg();
        activate(o.id);
        verifiedAccount(o);
        UUID item = releasedItem(o.id, "TRY", "1000.00", "100.00", 0);
        UUID id = request(o, "before-fix", "900.00").payout().id();
        // what the old query counted: the money turns out to be airline money
        jdbc.update("UPDATE escrow_items SET settlement_reason = 'TICKETING' WHERE order_item_id = ?", item);

        assertThatThrownBy(() -> payouts.approve(UUID.randomUUID(), "ADMIN", id, null))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("exceeds the payable balance");
        jdbc.update("UPDATE partner_payouts SET status = 'PROCESSING' WHERE id = ?", id);
        assertThatThrownBy(() -> payouts.markPaid(UUID.randomUUID(), "ADMIN", id, "REF-" + id.toString().substring(0, 8), null, null))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("exceeds the payable balance");
    }

    @Test
    void theBalanceCheckReportsACompanyThatCouldWithdrawMoreThanItsLedger() {
        Org fine = newOrg();
        releasedItem(fine.id, "TRY", "1000.00", "100.00", 0);
        Org bad = newOrg();
        // released without its SUPPLIER_PAYABLE credit (the ledger is append only: held first, then marked released)
        UUID item = heldItem(bad.id, "TRY", "1000.00", "100.00");
        jdbc.update("UPDATE escrow_items SET status = 'RELEASED', released_at = now() - interval '1 minute' WHERE order_item_id = ?", item);

        var job = new PayoutBalanceCheckJob(bean(EscrowItemRepository.class), balances, Clock.systemUTC(), bean(com.waylo.paymentservice.repository.LedgerEntryRepository.class));
        var findings = job.check();
        assertThat(findings).anySatisfy(f -> {
            assertThat(f.organizationId()).isEqualTo(bad.id);
            assertThat(f.released()).isEqualByComparingTo("900.00");
            assertThat(f.ledgerPayable()).isEqualByComparingTo("0.00");
        });
        assertThat(findings).noneMatch(f -> f.organizationId().equals(fine.id));
    }
}
