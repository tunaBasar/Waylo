package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.domain.CarCategory;
import com.waylo.carrentalservice.domain.CategoryRate;
import com.waylo.carrentalservice.domain.CategoryRateSeason;
import com.waylo.carrentalservice.domain.Transmission;
import com.waylo.carrentalservice.dto.SeasonDtos.*;
import com.waylo.carrentalservice.exception.BusinessRuleException;
import com.waylo.carrentalservice.repository.CategoryRateRepository;
import com.waylo.carrentalservice.repository.CategoryRateSeasonRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** D125 CAR-SEASON-PRICES-CONTRACT 1 and 3: season rules and the bulk action. */
class SeasonServiceTest {

    private final AuthGateway auth = mock(AuthGateway.class);
    private final CategoryRateRepository rates = mock(CategoryRateRepository.class);
    private final CategoryRateSeasonRepository seasons = mock(CategoryRateSeasonRepository.class);
    // 1 Feb 2027 00:30 Istanbul (31 Jan 21:30 UTC): "today" is 1 Feb in Istanbul
    private final Clock clock = Clock.fixed(Instant.parse("2027-01-31T21:30:00Z"), ZoneOffset.UTC);
    private final UUID org = UUID.randomUUID();
    private final UUID user = UUID.randomUUID();
    private final UUID branch = UUID.randomUUID();
    private final List<CategoryRate> own = new ArrayList<>();
    private final List<CategoryRateSeason> stored = new ArrayList<>();
    private SeasonService service;

    @BeforeEach
    void setUp() {
        service = new SeasonService(auth, clock, rates, seasons);
        when(rates.findByOrganizationId(org)).thenReturn(own);
        when(rates.lockByIds(any())).thenAnswer(i -> {
            Collection<UUID> ids = i.getArgument(0);
            return own.stream().filter(r -> ids.contains(r.id)).sorted(Comparator.comparing(r -> r.id)).toList();
        });
        when(rates.findAllById(any())).thenAnswer(i -> {
            Iterable<UUID> ids = i.getArgument(0);
            Set<UUID> set = new HashSet<>();
            ids.forEach(set::add);
            return own.stream().filter(r -> set.contains(r.id)).toList();
        });
        when(seasons.findByRateIdOrderByValidFrom(any())).thenAnswer(i ->
                stored.stream().filter(s -> s.rateId.equals(i.getArgument(0))).toList());
        when(seasons.findByRateIdInOrderByValidFrom(any())).thenAnswer(i -> {
            Collection<UUID> ids = i.getArgument(0);
            return stored.stream().filter(s -> ids.contains(s.rateId)).toList();
        });
        when(seasons.saveAndFlush(any())).thenAnswer(i -> { stored.add(i.getArgument(0)); return i.getArgument(0); });
        when(seasons.save(any())).thenAnswer(i -> { stored.add(i.getArgument(0)); return i.getArgument(0); });
    }

    private CategoryRate rate(String daily) {
        CategoryRate r = new CategoryRate();
        r.id = UUID.randomUUID();
        r.organizationId = org;
        r.branchId = branch;
        r.category = CarCategory.ECONOMY;
        r.transmission = Transmission.MANUAL;
        r.currency = "TRY";
        r.dailyRate = new BigDecimal(daily);
        own.add(r);
        when(rates.findById(r.id)).thenReturn(Optional.of(r));
        return r;
    }

    private static SeasonRequest season(String from, String to, String price) {
        return new SeasonRequest("Yaz", LocalDate.parse(from), LocalDate.parse(to), new BigDecimal(price));
    }

    @Test
    void createStoresTheSeasonAndOverlapIsRefusedWithTheOtherDates() {
        CategoryRate r = rate("1200.00");
        SeasonResponse s = service.create(user, org, r.id, season("2027-06-01", "2027-08-31", "1500"));
        assertThat(s.dailyRate()).isEqualByComparingTo("1500.00");
        verify(auth, atLeastOnce()).requireFleetManager(user, org);
        verify(rates).lockByIds(List.of(r.id));

        assertThatThrownBy(() -> service.create(user, org, r.id, season("2027-08-31", "2027-09-10", "1300")))
                .isInstanceOf(BusinessRuleException.class)
                .hasFieldOrPropertyWithValue("ruleCode", "SEASON_OVERLAP")
                .hasMessageContaining("2027-06-01").hasMessageContaining("2027-08-31");
        // the next day is fine: both days are included, nothing shared
        service.create(user, org, r.id, season("2027-09-01", "2027-09-10", "1300"));
        assertThat(stored).hasSize(2);
    }

    @Test
    void rangePastAndLimit() {
        CategoryRate r = rate("1200.00");
        assertThatThrownBy(() -> service.create(user, org, r.id, season("2027-06-10", "2027-06-01", "1500")))
                .hasFieldOrPropertyWithValue("ruleCode", "INVALID_SEASON_RANGE");
        assertThatThrownBy(() -> service.create(user, org, r.id, season("2027-01-01", "2027-01-31", "1500")))
                .hasFieldOrPropertyWithValue("ruleCode", "SEASON_IN_PAST");
        // may start in the past when it ends today (Istanbul)
        service.create(user, org, r.id, season("2027-01-01", "2027-02-01", "1500"));
        for (int i = 1; i < SeasonService.MAX_SEASONS; i++) {
            LocalDate d = LocalDate.of(2027, 3, 1).plusDays(i);
            service.create(user, org, r.id, new SeasonRequest(null, d, d, BigDecimal.TEN));
        }
        assertThatThrownBy(() -> service.create(user, org, r.id, season("2028-01-01", "2028-01-02", "1500")))
                .hasFieldOrPropertyWithValue("ruleCode", "SEASON_LIMIT");
    }

    @Test
    void updateMayKeepItsOwnDatesButNotTakeAnothers() {
        CategoryRate r = rate("1200.00");
        SeasonResponse a = service.create(user, org, r.id, season("2027-06-01", "2027-06-30", "1500"));
        service.create(user, org, r.id, season("2027-07-01", "2027-07-31", "1600"));
        when(seasons.findById(a.id())).thenReturn(stored.stream().filter(s -> s.id.equals(a.id())).findFirst());
        service.update(user, org, r.id, a.id(), season("2027-06-01", "2027-06-30", "1550"));
        assertThatThrownBy(() -> service.update(user, org, r.id, a.id(), season("2027-06-01", "2027-07-01", "1550")))
                .hasFieldOrPropertyWithValue("ruleCode", "SEASON_OVERLAP");
    }

    @Test
    void bulkPreviewStoresNothingAndApplyIsAllOrNothing() {
        CategoryRate a = rate("1200.00");
        CategoryRate b = rate("999.00");
        BulkSeasonRequest preview = new BulkSeasonRequest(null, branch, null, "Yaz", LocalDate.of(2027, 6, 1),
                LocalDate.of(2027, 8, 31), BulkAction.PERCENT, new BigDecimal("25"), 50, true);
        BulkSeasonResponse p = service.bulk(user, org, preview);
        assertThat(p.applied()).isFalse();
        assertThat(stored).isEmpty();
        Map<UUID, BigDecimal> prices = new HashMap<>();
        p.items().forEach(i -> prices.put(i.rateId(), i.newDailyRate()));
        assertThat(prices.get(a.id)).isEqualByComparingTo("1500.00");
        assertThat(prices.get(b.id)).isEqualByComparingTo("1250.00"); // 1248.75 to the nearest 50

        // b already has a season in August: apply refuses and stores nothing for a either
        service.create(user, org, b.id, season("2027-08-15", "2027-08-20", "1100"));
        BulkSeasonRequest apply = new BulkSeasonRequest(null, null, true, "Yaz", LocalDate.of(2027, 6, 1),
                LocalDate.of(2027, 8, 31), BulkAction.PERCENT, new BigDecimal("25"), 50, false);
        BulkSeasonResponse conflict = service.bulk(user, org, new BulkSeasonRequest(null, null, true, "Yaz",
                LocalDate.of(2027, 6, 1), LocalDate.of(2027, 8, 31), BulkAction.PERCENT, new BigDecimal("25"), 50, true));
        assertThat(conflict.items()).filteredOn(i -> i.rateId().equals(b.id)).singleElement()
                .satisfies(i -> assertThat(i.conflict()).isEqualTo("OVERLAP"));
        assertThatThrownBy(() -> service.bulk(user, org, apply)).hasFieldOrPropertyWithValue("ruleCode", "SEASON_OVERLAP");
        assertThat(stored).hasSize(1);

        BulkSeasonResponse ok = service.bulk(user, org, new BulkSeasonRequest(List.of(a.id), null, null, " Yaz ",
                LocalDate.of(2027, 6, 1), LocalDate.of(2027, 8, 31), BulkAction.PRICE, new BigDecimal("1750"), null, false));
        assertThat(ok.applied()).isTrue();
        assertThat(stored).hasSize(2);
        assertThat(stored.get(1).dailyRate).isEqualByComparingTo("1750.00");
        assertThat(stored.get(1).name).isEqualTo("Yaz");
    }

    @Test
    void bulkInputChecks() {
        rate("1200.00");
        LocalDate f = LocalDate.of(2027, 6, 1);
        assertThatThrownBy(() -> service.bulk(user, org, new BulkSeasonRequest(null, null, null, null, f, f,
                BulkAction.PERCENT, BigDecimal.TEN, 1, true))).hasFieldOrPropertyWithValue("ruleCode", "INVALID_SCOPE");
        assertThatThrownBy(() -> service.bulk(user, org, new BulkSeasonRequest(null, null, true, null, f, f,
                BulkAction.PERCENT, new BigDecimal("-91"), 1, true))).hasFieldOrPropertyWithValue("ruleCode", "INVALID_PERCENT");
        assertThatThrownBy(() -> service.bulk(user, org, new BulkSeasonRequest(null, null, true, null, f, f,
                BulkAction.PERCENT, new BigDecimal("301"), 1, true))).hasFieldOrPropertyWithValue("ruleCode", "INVALID_PERCENT");
        assertThatThrownBy(() -> service.bulk(user, org, new BulkSeasonRequest(null, null, true, null, f, f,
                BulkAction.PERCENT, BigDecimal.TEN, 7, true))).hasFieldOrPropertyWithValue("ruleCode", "INVALID_ROUNDING");
        assertThatThrownBy(() -> service.bulk(user, org, new BulkSeasonRequest(List.of(UUID.randomUUID()), null, null,
                null, f, f, BulkAction.PERCENT, BigDecimal.TEN, 1, true)))
                .isInstanceOf(com.waylo.carrentalservice.exception.ResourceNotFoundException.class);
    }

    @Test
    void newPriceRounding() {
        assertThat(SeasonService.newPrice(new BigDecimal("1000.00"), BulkAction.PERCENT, new BigDecimal("-90"), 50))
                .isEqualByComparingTo("100.00");
        assertThat(SeasonService.newPrice(new BigDecimal("100.00"), BulkAction.PERCENT, new BigDecimal("-90"), 50))
                .isEqualByComparingTo("50.00"); // 10 would round to 0: one step at least
        assertThat(SeasonService.newPrice(new BigDecimal("1234.00"), BulkAction.PERCENT, new BigDecimal("10"), 1))
                .isEqualByComparingTo("1357.00"); // 1357.40
        assertThat(SeasonService.newPrice(new BigDecimal("1234.00"), BulkAction.PERCENT, new BigDecimal("10"), 5))
                .isEqualByComparingTo("1355.00");
        assertThat(SeasonService.newPrice(new BigDecimal("1234.00"), BulkAction.PERCENT, new BigDecimal("10"), 10))
                .isEqualByComparingTo("1360.00");
    }
}
