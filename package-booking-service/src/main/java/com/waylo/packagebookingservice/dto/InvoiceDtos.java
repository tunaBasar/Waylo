package com.waylo.packagebookingservice.dto;

import com.waylo.packagebookingservice.domain.CustomerInvoiceProfile;
import com.waylo.packagebookingservice.domain.OrderInvoice;

import java.util.UUID;

/** DECISIONS-3112-CONTRACT 7.1 invoice data of an order and the saved profile. */
public final class InvoiceDtos {

    private InvoiceDtos() {}

    /** kind PERSONAL or COMPANY; company fields only for COMPANY. saveForNext stores the company data as the profile. */
    public record InvoiceRequest(String kind, String title, String taxOffice, String taxNumber, String address, String email,
                                 Boolean saveForNext) {}

    /** locked: the order is no longer PENDING, the snapshot can no longer change. */
    public record InvoiceResponse(UUID orderId, String kind, String title, String taxOffice, String taxNumber, String address,
                                  String email, boolean locked) {
        public static InvoiceResponse of(OrderInvoice i, boolean locked) {
            return new InvoiceResponse(i.getOrderId(), i.getKind().name(), i.getTitle(), i.getTaxOffice(), i.getTaxNumber(),
                    i.getAddress(), i.getEmail(), locked);
        }

        /** No row: the order was placed as Bireysel. */
        public static InvoiceResponse personal(UUID orderId, boolean locked) {
            return new InvoiceResponse(orderId, OrderInvoice.Kind.PERSONAL.name(), null, null, null, null, null, locked);
        }
    }

    public record ProfileResponse(String title, String taxOffice, String taxNumber, String address, String email) {
        public static ProfileResponse of(CustomerInvoiceProfile p) {
            return new ProfileResponse(p.getTitle(), p.getTaxOffice(), p.getTaxNumber(), p.getAddress(), p.getEmail());
        }
    }
}
