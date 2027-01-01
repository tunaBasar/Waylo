package com.waylo.hotelservice.event;

import com.waylo.hotelservice.repository.ReviewRepository;
import com.waylo.hotelservice.service.ReviewerName;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** D135: "Ayşe K." from the guest name, removed when the account is closed. */
class ReviewerNameTest {

    @Test
    void firstNameAndInitialOnly() {
        assertThat(ReviewerName.of("ayşe nur", "yılmaz")).isEqualTo("Ayşe Y.");
        assertThat(ReviewerName.of("İSMAİL", "özdemir")).isEqualTo("İsmail Ö.");
        assertThat(ReviewerName.of("Cem", null)).isEqualTo("Cem");
        assertThat(ReviewerName.of(" ", "Kaya")).isNull();
        assertThat(ReviewerName.of(null, null)).isNull();
    }

    @Test
    void accountDeletionRemovesTheName_otherEventsDoNothing() {
        ReviewRepository repo = mock(ReviewRepository.class);
        UUID user = UUID.randomUUID();
        when(repo.clearReviewerName(user)).thenReturn(2);
        AccountDeletionListener l = new AccountDeletionListener(repo, "localhost:9092");
        assertThat(l.handle("{\"eventType\":\"USER_DELETED\",\"userId\":\"" + user + "\"}")).isEqualTo(2);
        assertThat(l.handle("{\"eventType\":\"USER_UPDATED\",\"userId\":\"" + user + "\"}")).isZero();
        assertThat(l.handle("not json")).isZero();
        verify(repo, times(1)).clearReviewerName(user);
    }
}
