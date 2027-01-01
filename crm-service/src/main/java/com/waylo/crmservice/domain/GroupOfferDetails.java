package com.waylo.crmservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

/**
 * COMPANY-CUSTOMERS-CONTRACT 1.2: what a purchasing file needs besides the lines. All optional plain text written by
 * operations; an empty hotel or transport company reads "Belirlenecek". paymentMethods: comma list of HAVALE, KART, VADE,
 * KAPORA.
 */
@Embeddable
public class GroupOfferDetails {

    @Column(name = "hotel_name", length = 150)
    private String hotelName;
    /** D152: the hotel chosen from the public catalogue, null when typed by hand. */
    @Column(name = "hotel_id")
    private java.util.UUID hotelId;
    @Column(name = "hotel_stars")
    private Integer hotelStars;
    @Column(name = "transport_company", length = 150)
    private String transportCompany;
    @Column(name = "programme", length = 4000)
    private String programme;
    @Column(name = "included", length = 2000)
    private String included;
    @Column(name = "excluded", length = 2000)
    private String excluded;
    @Column(name = "cancellation_terms", length = 2000)
    private String cancellationTerms;
    @Column(name = "change_terms", length = 2000)
    private String changeTerms;
    @Column(name = "payment_methods", length = 40)
    private String paymentMethods;
    @Column(name = "payment_terms", length = 1000)
    private String paymentTerms;
    @Column(name = "contact_person", length = 200)
    private String contactPerson;
    @Column(name = "signing", length = 1000)
    private String signing;

    public GroupOfferDetails() {}

    public GroupOfferDetails(String hotelName, Integer hotelStars, String transportCompany, String programme, String included,
                             String excluded, String cancellationTerms, String changeTerms, String paymentMethods,
                             String paymentTerms, String contactPerson, String signing) {
        this.hotelName = hotelName;
        this.hotelStars = hotelStars;
        this.transportCompany = transportCompany;
        this.programme = programme;
        this.included = included;
        this.excluded = excluded;
        this.cancellationTerms = cancellationTerms;
        this.changeTerms = changeTerms;
        this.paymentMethods = paymentMethods;
        this.paymentTerms = paymentTerms;
        this.contactPerson = contactPerson;
        this.signing = signing;
    }

    public String getHotelName() { return hotelName; }
    public java.util.UUID getHotelId() { return hotelId; }

    /** D152: set once before the first save; only kept together with a hotel name. */
    public GroupOfferDetails withHotelId(java.util.UUID id) {
        this.hotelId = hotelName == null ? null : id;
        return this;
    }
    public Integer getHotelStars() { return hotelStars; }
    public String getTransportCompany() { return transportCompany; }
    public String getProgramme() { return programme; }
    public String getIncluded() { return included; }
    public String getExcluded() { return excluded; }
    public String getCancellationTerms() { return cancellationTerms; }
    public String getChangeTerms() { return changeTerms; }
    public String getPaymentMethods() { return paymentMethods; }
    public String getPaymentTerms() { return paymentTerms; }
    public String getContactPerson() { return contactPerson; }
    public String getSigning() { return signing; }
}
