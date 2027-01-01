package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.service.SplitService;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

class AdminSplitControllerTest {

    SplitService service = mock(SplitService.class);
    AdminSplitController controller = new AdminSplitController(service);

    @Test
    void adminOnly() {
        UUID id = UUID.randomUUID();
        assertThatThrownBy(() -> controller.get("USER", id)).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> controller.get(null, id)).isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(service);
        controller.get("ADMIN", id);
        verify(service).getForAdmin(id);
    }
}
