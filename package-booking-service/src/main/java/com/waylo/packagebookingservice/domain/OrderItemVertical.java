package com.waylo.packagebookingservice.domain;

/**
 * Siparis kaleminin ait oldugu dikey. v1 yalniz HOTEL fonksiyonel olarak desteklenir;
 * FLIGHT ve CAR modelde yer tutar, PRODUCT-ARCHITECTURE.md SS1 "dikeyler ayri" ilkesiyle uyumlu.
 */
public enum OrderItemVertical {
    HOTEL,
    FLIGHT,
    CAR,
    BUS,
    /** DECISIONS-3112-CONTRACT 8.3: a package tour of a travel agency, held in this service (package tour). */
    TOUR
}
