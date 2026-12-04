ALTER TABLE bills DROP COLUMN IF EXISTS not_received_note;
ALTER TABLE bills DROP COLUMN IF EXISTS not_received_by;
ALTER TABLE bills DROP COLUMN IF EXISTS not_received_at;

ALTER TABLE staff_shifts DROP COLUMN IF EXISTS close_note;
ALTER TABLE staff_shifts DROP COLUMN IF EXISTS counted_cash;
ALTER TABLE staff_shifts DROP COLUMN IF EXISTS expected_cash;
