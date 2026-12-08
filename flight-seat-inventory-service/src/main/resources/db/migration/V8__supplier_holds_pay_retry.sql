-- fox 08.12 (verify102): an unpaid Duffel hold order is paid again at most twice by the ticketing job, then failed at once.
-- ticket_pay_attempts: payment retries the job made for a TICKETING_UNKNOWN hold order.
-- supplier_credit_pending: crediting the supplier balance back failed; the job retries it with the same idempotency key.
ALTER TABLE supplier_holds ADD COLUMN IF NOT EXISTS ticket_pay_attempts INT NOT NULL DEFAULT 0;
ALTER TABLE supplier_holds ADD COLUMN IF NOT EXISTS supplier_credit_pending BOOLEAN NOT NULL DEFAULT FALSE;
