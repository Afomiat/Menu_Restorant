-- Cashier tools: the cash count when a shift ends, and money a cashier did not receive

-- What the cashier should have in cash (confirmed cash payments in the shift), what they counted, and why it differs
ALTER TABLE staff_shifts ADD COLUMN expected_cash NUMERIC(10, 2);
ALTER TABLE staff_shifts ADD COLUMN counted_cash NUMERIC(10, 2);
ALTER TABLE staff_shifts ADD COLUMN close_note TEXT NOT NULL DEFAULT '';

-- A cashier reports a collected bill whose money did not arrive or does not match; the manager is alerted
ALTER TABLE bills ADD COLUMN not_received_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE bills ADD COLUMN not_received_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE bills ADD COLUMN not_received_note TEXT NOT NULL DEFAULT '';
