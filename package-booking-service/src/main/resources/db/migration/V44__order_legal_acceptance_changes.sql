-- i3 (01.01.2027): an unticked acceptance box must not leave a valid acceptance behind. The acceptances of V34 stay as
-- evidence and are never updated; every later untick (accepted = false) and every tick again (accepted = true) is one row
-- here. An acceptance counts when the newest change of the order, user and share is a tick, or when there is none.
CREATE TABLE IF NOT EXISTS order_legal_acceptance_changes (
    id         UUID PRIMARY KEY,
    order_id   UUID        NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    share_id   UUID        NULL,
    user_id    UUID        NOT NULL,
    accepted   BOOLEAN     NOT NULL,
    channel    VARCHAR(8)  NOT NULL CHECK (channel IN ('WEB', 'APP')),
    changed_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_order_legal_acceptance_changes ON order_legal_acceptance_changes (order_id, user_id, changed_at);

GRANT SELECT, INSERT ON order_legal_acceptance_changes TO waylo_app;
