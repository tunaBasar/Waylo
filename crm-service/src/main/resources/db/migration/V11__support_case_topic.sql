-- V11 (contract 11.1): a support case needs no order. It carries either an order or a topic, never both, never neither.
-- Cases without an order belong to Waylo alone: supplier_organization_id stays NULL for them.
ALTER TABLE support_cases ALTER COLUMN order_id DROP NOT NULL;
ALTER TABLE support_cases ADD COLUMN topic VARCHAR(20);
ALTER TABLE support_cases ADD CONSTRAINT chk_support_case_topic
    CHECK (topic IS NULL OR topic IN ('GENERAL','BEFORE_ORDER','ACCESSIBILITY','BUSINESS'));
ALTER TABLE support_cases ADD CONSTRAINT chk_support_case_order_xor_topic
    CHECK ((order_id IS NULL) <> (topic IS NULL));
ALTER TABLE support_cases ADD CONSTRAINT chk_support_case_topic_no_supplier
    CHECK (topic IS NULL OR supplier_organization_id IS NULL);
CREATE INDEX idx_support_cases_topic_open ON support_cases (customer_id, status) WHERE order_id IS NULL;
