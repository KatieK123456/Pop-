-- Update: let the buyer or seller cancel a transaction
-- Safe to run on your existing database (keeps all data). Run once with:
--   psql pop_db -f cancel.sql

-- Each transaction is either 'completed' or 'cancelled'. Existing ones count as completed.
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'completed';
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_status_check;
ALTER TABLE transactions ADD CONSTRAINT transactions_status_check
  CHECK (status IN ('completed', 'cancelled'));

-- When it was cancelled and by whom
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMP;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS cancelled_by INTEGER REFERENCES users(id);
