package com.waylo.checkinservice.controller;

import com.waylo.checkinservice.domain.CheckinStatus;
import com.waylo.checkinservice.repository.CheckinRepository;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class InternalCheckinControllerTest {

    private final CheckinRepository repository = mock(CheckinRepository.class);
    private final InternalCheckinController controller = new InternalCheckinController(repository);
    private final UUID orderId = UUID.randomUUID();

    @Test
    void completedCheckinMeansCheckedIn() {
        when(repository.existsByOrderIdAndStatusIn(orderId, InternalCheckinController.COMPLETED)).thenReturn(true);
        assertThat(controller.checkedIn(orderId).checkedIn()).isTrue();
    }

    @Test
    void noCheckinMeansNotCheckedIn() {
        when(repository.existsByOrderIdAndStatusIn(orderId, InternalCheckinController.COMPLETED)).thenReturn(false);
        assertThat(controller.checkedIn(orderId).checkedIn()).isFalse();
    }

    @Test
    void cancelledAndNotCheckedInDoNotCount() {
        assertThat(InternalCheckinController.COMPLETED)
                .containsExactlyInAnyOrder(CheckinStatus.CHECKED_IN, CheckinStatus.BOARDING_PASS_ISSUED, CheckinStatus.BOARDED);
        controller.checkedIn(orderId);
        verify(repository).existsByOrderIdAndStatusIn(orderId, InternalCheckinController.COMPLETED);
    }
}
