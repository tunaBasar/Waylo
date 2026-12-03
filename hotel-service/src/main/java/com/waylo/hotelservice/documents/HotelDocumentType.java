package com.waylo.hotelservice.documents;

/** Partner onboarding documents (contract sec. 1.2). Both are required: the tax certificate once per organization, the tourism certificate once per hotel. */
public enum HotelDocumentType {
    TAX_CERTIFICATE(false),
    TOURISM_CERTIFICATE(true);

    private final boolean hotelLevel;

    HotelDocumentType(boolean hotelLevel) {
        this.hotelLevel = hotelLevel;
    }

    public boolean isHotelLevel() {
        return hotelLevel;
    }
}
