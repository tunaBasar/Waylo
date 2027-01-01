-- V15 (D138): topic DATE_CHANGE ("Tarih değişikliği"). Unlike the other topics it belongs to an order: the customer asks
-- to move the dates of an order (optionally one item), the company of that order sees it in its list.
-- PERSONAL_DATA (D144, "Kişisel verilerim (KVKK)") is a Waylo topic without an order, like GENERAL.
-- Rule: an order case has no topic or DATE_CHANGE; a case without an order has one of the Waylo topics.
ALTER TABLE support_cases DROP CONSTRAINT chk_support_case_topic;
ALTER TABLE support_cases ADD CONSTRAINT chk_support_case_topic
    CHECK (topic IS NULL OR topic IN ('GENERAL','BEFORE_ORDER','ACCESSIBILITY','BUSINESS','PERSONAL_DATA','DATE_CHANGE'));
ALTER TABLE support_cases DROP CONSTRAINT chk_support_case_order_xor_topic;
ALTER TABLE support_cases ADD CONSTRAINT chk_support_case_order_xor_topic
    CHECK ((order_id IS NOT NULL AND (topic IS NULL OR topic = 'DATE_CHANGE'))
        OR (order_id IS NULL AND topic IS NOT NULL AND topic <> 'DATE_CHANGE'));
ALTER TABLE support_cases DROP CONSTRAINT chk_support_case_topic_no_supplier;
ALTER TABLE support_cases ADD CONSTRAINT chk_support_case_topic_no_supplier
    CHECK (topic IS NULL OR topic = 'DATE_CHANGE' OR supplier_organization_id IS NULL);
