package com.waylo.authservice.service;

import com.waylo.authservice.domain.EmailCode;
import com.waylo.authservice.domain.EmailCodePurpose;
import com.waylo.authservice.repository.EmailCodeRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** D72 code life cycle: hash only, 15-minute expiry, 5 attempts, newest only, 60-second resend cooldown. */
class EmailCodeServiceTest {

    private static final UUID USER = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final EmailCodePurpose P = EmailCodePurpose.VERIFY_EMAIL;

    private EmailCodeRepository repo;
    private EmailCodeService service;

    @BeforeEach
    void setUp() {
        repo = mock(EmailCodeRepository.class);
        service = new EmailCodeService(repo, "test-secret-for-hmac");
        when(repo.findFirstByUserIdAndPurposeOrderByCreatedAtDesc(any(), any())).thenReturn(Optional.empty());
        when(repo.findTopByUserIdAndPurposeOrderByCreatedAtDesc(any(), any())).thenReturn(Optional.empty());
    }

    private EmailCode stored(String code, Instant createdAt) {
        return new EmailCode(USER, P, service.hash(USER, P, code), createdAt, createdAt.plus(EmailCodeService.TTL));
    }

    @Test
    void issue_returnsSixDigits_andStoresOnlyTheHmac() {
        String code = service.issue(USER, P);

        assertThat(code).matches("\\d{6}");
        ArgumentCaptor<EmailCode> saved = ArgumentCaptor.forClass(EmailCode.class);
        verify(repo).save(saved.capture());
        EmailCode row = saved.getValue();
        assertThat(row.getCodeHash()).hasSize(64).doesNotContain(code);
        assertThat(row.getCodeHash()).isEqualTo(service.hash(USER, P, code));
        assertThat(Duration.between(row.getCreatedAt(), row.getExpiresAt())).isEqualTo(Duration.ofMinutes(15));
        assertThat(row.getAttempts()).isZero();
    }

    @Test
    void hash_isKeyedBySecretUserAndPurpose() {
        EmailCodeService other = new EmailCodeService(repo, "another-secret");
        assertThat(other.hash(USER, P, "123456")).isNotEqualTo(service.hash(USER, P, "123456"));
        assertThat(service.hash(USER, EmailCodePurpose.RESET_PASSWORD, "123456")).isNotEqualTo(service.hash(USER, P, "123456"));
        assertThat(service.hash(UUID.randomUUID(), P, "123456")).isNotEqualTo(service.hash(USER, P, "123456"));
    }

    @Test
    void issue_deletesOnlyExpiredCodes_theReplacedOneStaysToBeRecognised_z6() {
        when(repo.findFirstByUserIdAndPurposeOrderByCreatedAtDesc(USER, P))
                .thenReturn(Optional.of(stored("111111", Instant.now().minusSeconds(120))));

        service.issue(USER, P);

        InOrder order = inOrder(repo);
        order.verify(repo).deleteExpiredFor(eq(USER), eq(P), any(Instant.class));
        order.verify(repo).save(any(EmailCode.class));
        verify(repo, never()).deleteAllFor(any(), any());
    }

    @Test
    void replacedCode_hasItsOwnAnswer_andCostsNoTry_z6() {
        EmailCode old = stored("111111", Instant.now().minusSeconds(120));
        EmailCode newest = stored("222222", Instant.now().minusSeconds(30));
        when(repo.findTopByUserIdAndPurposeOrderByCreatedAtDesc(USER, P)).thenReturn(Optional.of(newest));
        when(repo.findByUserIdAndPurpose(USER, P)).thenReturn(List.of(old, newest));

        EmailCodeService.Outcome o = service.verify(USER, P, "111111");
        assertThat(o.valid()).isFalse();
        assertThat(o.message()).isEqualTo("Bu kod artık geçerli değil, son gelen kodu yazın.");
        assertThat(newest.getAttempts()).isZero();

        EmailCodeService.Outcome wrong = service.verify(USER, P, "999999");
        assertThat(wrong.message()).isEqualTo("Kod hatalı. 4 deneme hakkınız kaldı.");
        assertThat(newest.getAttempts()).isEqualTo(1);
        assertThat(service.verify(USER, P, "222222").valid()).isTrue();
    }

    @Test
    void issue_within60Seconds_isRefusedWithSecondsLeft() {
        when(repo.findFirstByUserIdAndPurposeOrderByCreatedAtDesc(USER, P))
                .thenReturn(Optional.of(stored("111111", Instant.now().minusSeconds(20))));

        assertThatThrownBy(() -> service.issue(USER, P))
                .isInstanceOf(CodeResendTooSoonException.class)
                .satisfies(e -> assertThat(((CodeResendTooSoonException) e).getSecondsLeft()).isBetween(39L, 40L));
        verify(repo, never()).save(any());
        verify(repo, never()).deleteAllFor(any(), any());
    }

    @Test
    void issue_after60Seconds_isAllowed() {
        when(repo.findFirstByUserIdAndPurposeOrderByCreatedAtDesc(USER, P))
                .thenReturn(Optional.of(stored("111111", Instant.now().minusSeconds(61))));

        assertThat(service.issue(USER, P)).matches("\\d{6}");
    }

    @Test
    void verify_rightCode_isValidOnce() {
        EmailCode row = stored("123456", Instant.now());
        when(repo.findTopByUserIdAndPurposeOrderByCreatedAtDesc(USER, P)).thenReturn(Optional.of(row));

        assertThat(service.verify(USER, P, " 123456 ").valid()).isTrue();
        assertThat(row.getConsumedAt()).isNotNull();

        EmailCodeService.Outcome again = service.verify(USER, P, "123456");
        assertThat(again.valid()).isFalse();
        assertThat(again.message()).isEqualTo("Kodun süresi doldu, yeni kod isteyin.");
    }

    @Test
    void verify_wrongCode_countsDownAttempts_thenTheCodeIsDead() {
        EmailCode row = stored("123456", Instant.now());
        when(repo.findTopByUserIdAndPurposeOrderByCreatedAtDesc(USER, P)).thenReturn(Optional.of(row));

        assertThat(service.verify(USER, P, "000000").message()).isEqualTo("Kod hatalı. 4 deneme hakkınız kaldı.");
        assertThat(service.verify(USER, P, "000001").message()).isEqualTo("Kod hatalı. 3 deneme hakkınız kaldı.");
        assertThat(service.verify(USER, P, "000002").message()).isEqualTo("Kod hatalı. 2 deneme hakkınız kaldı.");
        assertThat(service.verify(USER, P, "000003").message()).isEqualTo("Kod hatalı. 1 deneme hakkınız kaldı.");
        assertThat(service.verify(USER, P, "000004").message()).isEqualTo("Kodun süresi doldu, yeni kod isteyin.");
        assertThat(row.getAttempts()).isEqualTo(5);

        // Even the right code is refused after 5 wrong attempts
        EmailCodeService.Outcome dead = service.verify(USER, P, "123456");
        assertThat(dead.valid()).isFalse();
        assertThat(dead.message()).isEqualTo("Kodun süresi doldu, yeni kod isteyin.");
        assertThat(row.getConsumedAt()).isNull();
    }

    @Test
    void verify_expiredCode_isRefused() {
        EmailCode row = stored("123456", Instant.now().minus(Duration.ofMinutes(16)));
        when(repo.findTopByUserIdAndPurposeOrderByCreatedAtDesc(USER, P)).thenReturn(Optional.of(row));

        EmailCodeService.Outcome out = service.verify(USER, P, "123456");

        assertThat(out.valid()).isFalse();
        assertThat(out.message()).isEqualTo("Kodun süresi doldu, yeni kod isteyin.");
        assertThat(row.getAttempts()).isZero();
    }

    @Test
    void verify_noCode_isRefused() {
        assertThat(service.verify(USER, P, "123456").message()).isEqualTo("Kodun süresi doldu, yeni kod isteyin.");
    }

    @Test
    void verify_onlyTheNewestCodeIsChecked() {
        // The repository hands back the newest row: an older code's digits do not match it.
        EmailCode newest = stored("222222", Instant.now());
        when(repo.findTopByUserIdAndPurposeOrderByCreatedAtDesc(USER, P)).thenReturn(Optional.of(newest));

        assertThat(service.verify(USER, P, "111111").valid()).isFalse();
        assertThat(service.verify(USER, P, "222222").valid()).isTrue();
    }

    @Test
    void verify_twoParallelWrongAttempts_bothCount() throws Exception {
        EmailCode row = stored("123456", Instant.now());
        // Simulates the PESSIMISTIC_WRITE row lock: taken by the locking read, released when the attempt is saved.
        ReentrantLock rowLock = new ReentrantLock();
        when(repo.findTopByUserIdAndPurposeOrderByCreatedAtDesc(USER, P)).thenAnswer(inv -> {
            rowLock.lock();
            return Optional.of(row);
        });
        when(repo.save(any(EmailCode.class))).thenAnswer(inv -> {
            if (rowLock.isHeldByCurrentThread()) {
                rowLock.unlock();
            }
            return inv.getArgument(0);
        });
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            List<Future<EmailCodeService.Outcome>> results = new ArrayList<>();
            for (String wrong : List.of("000000", "000001")) {
                results.add(pool.submit(() -> {
                    start.await();
                    return service.verify(USER, P, wrong);
                }));
            }
            start.countDown();
            for (Future<EmailCodeService.Outcome> f : results) {
                assertThat(f.get(5, TimeUnit.SECONDS).valid()).isFalse();
            }
        } finally {
            pool.shutdownNow();
        }

        assertThat(row.getAttempts()).isEqualTo(2);
    }

    @Test
    void blankSecret_failsAtStartup() {
        assertThatThrownBy(() -> new EmailCodeService(repo, " ")).isInstanceOf(IllegalStateException.class);
    }
}
