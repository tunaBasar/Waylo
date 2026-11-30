package com.waylo.busservice.config;

import com.waylo.busservice.service.ScheduleRunner;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.scheduling.TaskScheduler;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** The disabled case is the bean's @ConditionalOnProperty, so there is no bean to call. */
class ScheduleAutomationTest {

    private final ScheduleRunner runner = mock(ScheduleRunner.class);
    private final TaskScheduler scheduler = mock(TaskScheduler.class);

    @Test
    void catchUpRunsTheDailyJobOnceAfterTheDelay() {
        new ScheduleAutomation(runner, scheduler, 60000L).scheduleCatchUp();

        ArgumentCaptor<Runnable> task = ArgumentCaptor.forClass(Runnable.class);
        ArgumentCaptor<Instant> at = ArgumentCaptor.forClass(Instant.class);
        verify(scheduler).schedule(task.capture(), at.capture());
        verify(runner, never()).applyAll(null);
        assertThat(at.getValue()).isAfter(Instant.now().plusSeconds(50));

        task.getValue().run();
        verify(runner, times(1)).applyAll(null);
    }

    @Test
    void runnerFailureIsCaughtNotThrown() {
        when(runner.applyAll(null)).thenThrow(new IllegalStateException("boom"));
        ScheduleAutomation job = new ScheduleAutomation(runner, scheduler, 60000L);

        assertThatCode(job::run).doesNotThrowAnyException();
        verify(runner, times(1)).applyAll(null);
    }
}
