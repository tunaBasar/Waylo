package com.waylo.hotelservice.automation;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.scheduling.TaskScheduler;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AutomationSchedulerTest {

    private final AutomationService service = mock(AutomationService.class);
    private final TaskScheduler scheduler = mock(TaskScheduler.class);

    @Test
    void catchUpRunsTheDailyJobOnceAfterTheDelay() {
        new AutomationScheduler(service, true, scheduler, 60000L).scheduleCatchUp();

        ArgumentCaptor<Runnable> task = ArgumentCaptor.forClass(Runnable.class);
        ArgumentCaptor<Instant> at = ArgumentCaptor.forClass(Instant.class);
        verify(scheduler).schedule(task.capture(), at.capture());
        verify(service, never()).applyAllHotels();
        assertThat(at.getValue()).isAfter(Instant.now().plusSeconds(50));

        task.getValue().run();
        verify(service, times(1)).applyAllHotels();
    }

    @Test
    void catchUpDoesNothingWhenDisabled() {
        new AutomationScheduler(service, false, scheduler, 60000L).scheduleCatchUp();

        verify(scheduler, never()).schedule(any(Runnable.class), any(Instant.class));
        verify(service, never()).applyAllHotels();
    }

    @Test
    void generatorFailureIsCaughtNotThrown() {
        when(service.applyAllHotels()).thenThrow(new IllegalStateException("boom"));
        AutomationScheduler job = new AutomationScheduler(service, true, scheduler, 60000L);

        assertThatCode(job::run).doesNotThrowAnyException();
        verify(service, times(1)).applyAllHotels();
    }
}
