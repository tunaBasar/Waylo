package com.waylo.crmservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

/**
 * COMPANY-CUSTOMERS-CONTRACT 1.6: optional invoice identity of the institution (stands on the offer) and counts per age
 * group. adults are 18 to 64 when the groups are used; leaders (teachers, guides) are counted within adults and seniors,
 * girls and boys are only for the rooms. All null on old requests, which keep their single children ages.
 */
@Embeddable
public class GroupRequestExtra {

    @Column(name = "billing_title", length = 200)
    private String billingTitle;
    @Column(name = "billing_tax_office", length = 100)
    private String billingTaxOffice;
    @Column(name = "billing_tax_number", length = 11)
    private String billingTaxNumber;
    @Column(name = "billing_phone", length = 20)
    private String billingPhone;
    @Column(name = "infants")
    private Integer infants;
    @Column(name = "kids_3_6")
    private Integer kids3to6;
    @Column(name = "kids_7_12")
    private Integer kids7to12;
    @Column(name = "kids_13_17")
    private Integer kids13to17;
    @Column(name = "seniors")
    private Integer seniors;
    @Column(name = "girls")
    private Integer girls;
    @Column(name = "boys")
    private Integer boys;
    @Column(name = "leaders")
    private Integer leaders;

    public GroupRequestExtra() {}

    public GroupRequestExtra(String billingTitle, String billingTaxOffice, String billingTaxNumber, String billingPhone,
                             Integer infants, Integer kids3to6, Integer kids7to12, Integer kids13to17, Integer seniors,
                             Integer girls, Integer boys, Integer leaders) {
        this.billingTitle = billingTitle;
        this.billingTaxOffice = billingTaxOffice;
        this.billingTaxNumber = billingTaxNumber;
        this.billingPhone = billingPhone;
        this.infants = infants;
        this.kids3to6 = kids3to6;
        this.kids7to12 = kids7to12;
        this.kids13to17 = kids13to17;
        this.seniors = seniors;
        this.girls = girls;
        this.boys = boys;
        this.leaders = leaders;
    }

    /** Children counted by the age groups (0 on old requests). */
    public int groupChildren() {
        return n(infants) + n(kids3to6) + n(kids7to12) + n(kids13to17);
    }

    private static int n(Integer v) { return v == null ? 0 : v; }

    public String getBillingTitle() { return billingTitle; }
    public String getBillingTaxOffice() { return billingTaxOffice; }
    public String getBillingTaxNumber() { return billingTaxNumber; }
    public String getBillingPhone() { return billingPhone; }
    public Integer getInfants() { return infants; }
    public Integer getKids3to6() { return kids3to6; }
    public Integer getKids7to12() { return kids7to12; }
    public Integer getKids13to17() { return kids13to17; }
    public Integer getSeniors() { return seniors; }
    public Integer getGirls() { return girls; }
    public Integer getBoys() { return boys; }
    public Integer getLeaders() { return leaders; }
}
