-- V46 (COMPANY-CUSTOMERS-CONTRACT 2.2, 3.1 and 3.4, D132): company customers.
-- orders.cost_code: "Masraf ya da proje kodu", optional, the customer sets it before and after paying (at most 40 characters).
-- customer_invoice_profiles.last_kind: the invoice kind used last (PERSONAL or COMPANY), the payment page starts with it.
-- customer_invoice_profiles.accounting_email: "Muhasebeye gönder" target, stored with the company invoice data.
-- Not tenant owned (same as orders and the profiles, see V12 and V35): the service checks the customer.
ALTER TABLE orders ADD COLUMN cost_code VARCHAR(40);

ALTER TABLE customer_invoice_profiles ADD COLUMN last_kind VARCHAR(10);
ALTER TABLE customer_invoice_profiles ADD COLUMN accounting_email VARCHAR(254);
ALTER TABLE customer_invoice_profiles ADD CONSTRAINT ck_invoice_profiles_last_kind CHECK (last_kind IS NULL OR last_kind IN ('PERSONAL', 'COMPANY'));
