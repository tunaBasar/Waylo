-- DECISIONS-3112 6.4 (LEGAL-DRAFTS-CONTRACT section 4): the customer's acceptance of the pre-information form and the distance
-- sales contract before paying. One row per order, user, share (NULL = the whole order) and document version. Kept as evidence,
-- never updated or deleted by the application. Like orders, the table is not under row level security (customer reads are
-- checked in code on orders.customer_id and the split members); granted to waylo_app like V28.
CREATE TABLE IF NOT EXISTS order_legal_acceptances (
    id               UUID PRIMARY KEY,
    order_id         UUID         NOT NULL REFERENCES orders (id),
    share_id         UUID         NULL,
    user_id          UUID         NOT NULL,
    document_version VARCHAR(64)  NOT NULL,
    channel          VARCHAR(8)   NOT NULL CHECK (channel IN ('WEB', 'APP')),
    accepted_at      TIMESTAMPTZ  NOT NULL
);

-- NULL share_id must also be unique per order, user and version: coalesce to a fixed zero uuid inside the index only.
CREATE UNIQUE INDEX IF NOT EXISTS ux_order_legal_acceptance
    ON order_legal_acceptances (order_id, user_id, COALESCE(share_id, '00000000-0000-0000-0000-000000000000'::uuid), document_version);
CREATE INDEX IF NOT EXISTS ix_order_legal_acceptance_order ON order_legal_acceptances (order_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON order_legal_acceptances TO waylo_app;
