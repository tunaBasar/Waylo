-- D136 4 (MONTH-END-CONTRACT.md): a note on a reconciliation finding, optionally closing it. Never touches money.
-- Append only: a later note (or a later close) is a new row; who wrote it and when is kept.
CREATE TABLE reconciliation_notes (
    id                 UUID PRIMARY KEY,
    reconciliation_id  UUID NOT NULL REFERENCES payment_reconciliations (id),
    author_id          UUID NOT NULL,
    author_name        VARCHAR(200),
    note               VARCHAR(1000) NOT NULL CHECK (char_length(note) >= 3),
    closes             BOOLEAN NOT NULL DEFAULT FALSE,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_reconciliation_notes_rec ON reconciliation_notes (reconciliation_id, created_at);

CREATE FUNCTION reconciliation_notes_append_only() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'reconciliation_notes is append only';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_reconciliation_notes_append_only BEFORE UPDATE OR DELETE ON reconciliation_notes
    FOR EACH ROW EXECUTE FUNCTION reconciliation_notes_append_only();
