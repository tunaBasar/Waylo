-- PERSONA-FIXES-CONTRACT 5.7: an APPROVED document can be rejected later ("Onayı geri al").
-- The time of that revocation is kept so the public catalogue treats the hotel like one whose document was never
-- approved, while legacy hotels that never had a document keep their current behaviour.
ALTER TABLE hotel_documents ADD COLUMN approval_revoked_at TIMESTAMPTZ;
