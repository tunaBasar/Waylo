package com.waylo.flightservice.service;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.scheduling.TaskScheduler;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class FlightScheduleJobTest {

    private final FlightScheduleGenerator generator = mock(FlightScheduleGenerator.class);
    private final TaskScheduler scheduler = mock(TaskScheduler.class);

    @Test
    void catchUpRunsTheGeneratorOnceAfterTheDelay() {
        new FlightScheduleJob(generator, true, scheduler, 60000L).scheduleCatchUp();

        ArgumentCaptor<Runnable> task = ArgumentCaptor.forClass(Runnable.class);
        ArgumentCaptor<Instant> at = ArgumentCaptor.forClass(Instant.class);
        verify(scheduler).schedule(task.capture(), at.capture());
        verify(generator, never()).applyAll();
        org.assertj.core.api.Assertions.assertThat(at.getValue()).isAfter(Instant.now().plusSeconds(50));

        task.getValue().run();
        verify(generator, times(1)).applyAll();
    }

    @Test
    void catchUpDoesNothingWhenDisabled() {
        new FlightScheduleJob(generator, false, scheduler, 60000L).scheduleCatchUp();

        verify(scheduler, never()).schedule(any(Runnable.class), any(Instant.class));
        verify(generator, never()).applyAll();
    }

    @Test
    void generatorFailureIsCaughtNotThrown() {
        when(generator.applyAll()).thenThrow(new IllegalStateException("boom"));
        FlightScheduleJob job = new FlightScheduleJob(generator, true, scheduler, 60000L);

        assertThatCode(job::run).doesNotThrowAnyException();
        verify(generator, times(1)).applyAll();
    }
}
