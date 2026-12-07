package com.waylo.hotelservice.service;

import com.waylo.hotelservice.client.ActiveOrganizationIdsCache;
import com.waylo.hotelservice.client.AuthAccessClient;
import com.waylo.hotelservice.domain.Hotel;
import com.waylo.hotelservice.dto.HotelMapper;
import com.waylo.hotelservice.dto.HotelRequest;
import com.waylo.hotelservice.repository.HotelRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class HotelServiceImplProvinceTest {

    @Test
    void createStoresProvinceInTurkishSpelling() {
        HotelRepository repository = mock(HotelRepository.class);
        HotelMapper mapper = mock(HotelMapper.class);
        HotelServiceImpl service = new HotelServiceImpl(repository, mapper,
                new ActiveOrganizationIdsCache(mock(AuthAccessClient.class), 0),
                mock(com.waylo.hotelservice.documents.ExpiredCertificateHotelIdsCache.class));
        HotelRequest request = new HotelRequest("Grand Hotel", "Istanbul", "Turkey", "123 Main St", 4, "A great hotel",
                BigDecimal.valueOf(41.0), BigDecimal.valueOf(29.0), UUID.randomUUID());
        Hotel mapped = new Hotel();
        mapped.setCity("Istanbul");
        when(mapper.toEntity(request)).thenReturn(mapped);
        when(repository.save(any(Hotel.class))).thenAnswer(inv -> inv.getArgument(0));

        service.create(request);

        ArgumentCaptor<Hotel> saved = ArgumentCaptor.forClass(Hotel.class);
        verify(repository).save(saved.capture());
        assertThat(saved.getValue().getCity()).isEqualTo("İstanbul");
    }
}
