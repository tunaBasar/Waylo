-- V47 (COMPANY-CUSTOMERS-CONTRACT 3.4, D132): "Muhasebeye gönder". One row per document sent to the customer's stored
-- accounting address; at most 5 per customer and Istanbul day (checked in code). No free text is stored or sent.
-- Not tenant owned (same as orders): the service checks the customer.
CREATE TABLE accounting_sends (
    id          UUID         PRIMARY KEY,
    customer_id UUID         NOT NULL,
    order_id    UUID         NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    sent_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_accounting_sends_customer ON accounting_sends (customer_id, sent_at DESC);
