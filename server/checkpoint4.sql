-- Checkpoint 4 database update: rental calendar and "mark as returned"
-- Safe to run on your existing database (keeps all your data), and safe to run twice.
-- Run once with:  psql pop_db -f checkpoint4.sql

-- Rentals now have a start and end date
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS start_date DATE;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS end_date DATE;
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_dates_check;
ALTER TABLE transactions ADD CONSTRAINT transactions_dates_check
  CHECK (end_date IS NULL OR end_date >= start_date);

-- A rental can now be marked as returned
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS returned_at TIMESTAMP;
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_status_check;
ALTER TABLE transactions ADD CONSTRAINT transactions_status_check
  CHECK (status IN ('completed', 'cancelled', 'returned'));

-- Rentals made before the calendar existed: give them a one-week window starting the day they happened
UPDATE transactions
SET start_date = date::date, end_date = date::date + 6
WHERE type = 'rent' AND start_date IS NULL;

-- Renting no longer takes an item off the feed (only its dates are reserved),
-- so put rent listings that were marked unavailable back on the feed
UPDATE listings SET status = 'available'
WHERE listing_type = 'rent' AND status = 'unavailable';
