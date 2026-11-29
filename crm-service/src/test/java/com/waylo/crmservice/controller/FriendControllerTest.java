package com.waylo.crmservice.controller;

import com.waylo.crmservice.dto.FriendDtos.FriendRequestBody;
import com.waylo.crmservice.service.FriendService;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

class FriendControllerTest {

    private final FriendService service = mock(FriendService.class);
    private final FriendController controller = new FriendController(service);

    @Test
    void request_alwaysAcceptedWithSameBody() {
        UUID me = UUID.randomUUID();
        var known = controller.request(me, new FriendRequestBody("known@example.test"));
        var unknown = controller.request(me, new FriendRequestBody("unknown@example.test"));

        assertThat(known.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
        assertThat(unknown.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
        assertThat(known.getBody().data()).isEqualTo(unknown.getBody().data());
        verify(service).request(me, "known@example.test");
    }

    @Test
    void parseIds_dedupesAndRejectsTooMany() {
        UUID a = UUID.randomUUID();
        assertThat(FriendController.parseIds(a + "," + a + ", ")).containsExactly(a);
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < FriendController.MAX_IDS + 1; i++) sb.append(UUID.randomUUID()).append(',');
        assertThatThrownBy(() -> FriendController.parseIds(sb.toString())).isInstanceOf(IllegalArgumentException.class);
    }
}
