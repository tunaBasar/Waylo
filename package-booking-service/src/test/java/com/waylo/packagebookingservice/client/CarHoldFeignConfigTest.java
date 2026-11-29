package com.waylo.packagebookingservice.client;

import com.waylo.packagebookingservice.exception.CarRejectedException;
import feign.Request;
import feign.Response;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Driving licence gate codes of the car hold reach the client unchanged (DRIVER-LICENCE-CONTRACT.md). */
class CarHoldFeignConfigTest {

    private static Exception decode(int status, String body) {
        Request request = Request.create(Request.HttpMethod.POST, "http://car-rental-service/internal/car-holds",
                Map.of(), null, StandardCharsets.UTF_8, null);
        Response response = Response.builder().status(status).reason("x").request(request).headers(Map.of())
                .body(body, StandardCharsets.UTF_8).build();
        return new CarHoldFeignConfig().carHoldErrorDecoder().decode("CarHoldClient#hold", response);
    }

    @Test
    void decode_licenceGateCodesAndMessagesPassThrough() {
        for (String code : new String[] {"DRIVER_LICENCE_REQUIRED", "DRIVER_LICENCE_PENDING", "DRIVER_LICENCE_REJECTED",
                "DRIVER_LICENCE_EXPIRED", "DRIVER_LICENCE_CLASS", "DRIVER_LICENCE_TOO_NEW", "DRIVER_TOO_YOUNG"}) {
            assertPassThrough(code);
        }
    }

    private static void assertPassThrough(String code) {
        Exception ex = decode(422, "{\"status\":422,\"error\":\"" + code + "\",\"message\":\"msg " + code + "\",\"path\":\"/internal/car-holds\"}");
        assertThat(ex).isInstanceOfSatisfying(CarRejectedException.class, e -> {
            assertThat(e.getCode()).isEqualTo(code);
            assertThat(e.getMessage()).isEqualTo("msg " + code);
            assertThat(e.getCarStatus()).isEqualTo(422);
        });
    }

    @Test
    void decode_409KeepsConflictStatus() {
        Exception ex = decode(409, "{\"error\":\"NO_VEHICLE_AVAILABLE\",\"message\":\"none\"}");
        assertThat(ex).isInstanceOfSatisfying(CarRejectedException.class, e -> {
            assertThat(e.getCode()).isEqualTo("NO_VEHICLE_AVAILABLE");
            assertThat(e.getCarStatus()).isEqualTo(409);
        });
    }
}
