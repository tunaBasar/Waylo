-- TAX-ADMIN-CONTRACT.md 1.5: the order item keeps the tax lines of the sale ([{type, rate, amount}]), null without rates.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS tax_lines_json TEXT;
