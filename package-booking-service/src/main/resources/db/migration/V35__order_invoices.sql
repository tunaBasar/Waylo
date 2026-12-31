-- V35 (DECISIONS-3112-CONTRACT 7.1): invoice data of an order, "Fatura: Bireysel / Kurumsal".
-- order_invoices is a snapshot taken while the order is PENDING and frozen once it is paid: later profile changes never
-- touch an old order. customer_invoice_profiles is the customer's saved data for the next order (own row only).
-- Not tenant owned (same as orders, see V12): partners read an order's invoice only through their own order item, the
-- service checks the organization and that the order is paid. Waylo does not issue invoices, the seller does.
CREATE TABLE order_invoices (
    order_id    UUID         PRIMARY KEY REFERENCES orders (id) ON DELETE CASCADE,
    customer_id UUID         NOT NULL,
    kind        VARCHAR(10)  NOT NULL,
    title       VARCHAR(200),
    tax_office  VARCHAR(100),
    tax_number  VARCHAR(11),
    address     VARCHAR(255),
    email       VARCHAR(254),
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT ck_order_invoices_kind CHECK (kind IN ('PERSONAL', 'COMPANY')),
    CONSTRAINT ck_order_invoices_company CHECK (kind = 'PERSONAL' OR (title IS NOT NULL AND tax_office IS NOT NULL
        AND tax_number IS NOT NULL AND address IS NOT NULL AND email IS NOT NULL)),
    CONSTRAINT ck_order_invoices_tax_number CHECK (tax_number IS NULL OR tax_number ~ '^[0-9]{10,11}$')
);

CREATE TABLE customer_invoice_profiles (
    customer_id UUID         PRIMARY KEY,
    title       VARCHAR(200) NOT NULL,
    tax_office  VARCHAR(100) NOT NULL,
    tax_number  VARCHAR(11)  NOT NULL,
    address     VARCHAR(255) NOT NULL,
    email       VARCHAR(254) NOT NULL,
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT ck_invoice_profiles_tax_number CHECK (tax_number ~ '^[0-9]{10,11}$')
);
