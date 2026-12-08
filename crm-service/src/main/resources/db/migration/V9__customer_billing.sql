-- IYZICO-CONTRACT.md 3.1: billing address and city of a customer, asked once before the first hosted payment
-- (iyzico buyer.registrationAddress, billingAddress). Phone stays in customers.phone.
ALTER TABLE customers ADD COLUMN billing_address VARCHAR(255);
ALTER TABLE customers ADD COLUMN billing_city VARCHAR(100);
