import express from "express";
import { pool } from "../db.js";
import { LISTING_FIELDS, MAX_DAYS_AHEAD, MAX_RENTAL_DAYS, checkIdParam, isDay, isId } from "../shared.js";

const router = express.Router();
router.param("id", checkIdParam);

// Listing details plus what happened in the transaction (shared by Closet and Sold)
const TRANSACTION_COLUMNS = `
  ${LISTING_FIELDS},
  transactions.id AS transaction_id, transactions.type AS transaction_type,
  COALESCE(transactions.price, listings.price) AS paid_price,
  transactions.date AS transaction_date,
  transactions.status AS transaction_status, transactions.cancelled_at, transactions.returned_at,
  transactions.start_date, transactions.end_date,
  CURRENT_DATE::text AS today`;

// Ends a database transaction early and sends an error message
async function stop(client, res, status, error) {
  await client.query("ROLLBACK");
  return res.status(status).json({ error });
}

// POST /api/listings/:id/checkout - simulated buy, or a rental reservation
// Body: { buyer_id, agreed, start_date, end_date }
//   agreed = the buyer checked "I understand" on the disclosure
//   start_date / end_date = "2026-12-03" style dates, only for rent listings
// Buying marks the listing unavailable. Renting only reserves those dates, so the item
// stays on the feed and other students can reserve different dates.
router.post("/listings/:id/checkout", async (req, res) => {
  const { buyer_id, agreed, start_date, end_date } = req.body;

  if (!isId(buyer_id)) {
    return res.status(401).json({ error: "You must be logged in to buy or rent." });
  }
  if (!agreed) {
    return res.status(400).json({ error: "Please confirm you understand how checkout works on Pop." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // FOR UPDATE locks this listing row, so two people can't buy it (or book the same dates) at once
    const found = await client.query(
      "SELECT id, seller_id, price, listing_type, status FROM listings WHERE id = $1 FOR UPDATE",
      [req.params.id]
    );
    const listing = found.rows[0];

    if (!listing || listing.status === "removed") return stop(client, res, 404, "Listing not found.");
    if (listing.seller_id === Number(buyer_id)) {
      return stop(client, res, 400, "You can't buy or rent your own listing.");
    }
    if (listing.status !== "available") {
      return stop(client, res, 409, "Sorry, this item is no longer available.");
    }

    let saved;
    if (listing.listing_type === "rent") {
      if (!isDay(start_date) || !isDay(end_date)) {
        return stop(client, res, 400, "Please pick a start and end date for your rental.");
      }
      const check = await client.query(
        `SELECT ($1::date - CURRENT_DATE) AS days_ahead, ($2::date - $1::date + 1) AS length`,
        [start_date, end_date]
      );
      const { days_ahead, length } = check.rows[0];
      if (days_ahead < 0) return stop(client, res, 400, "Your rental can't start in the past.");
      if (length < 1) return stop(client, res, 400, "The end date must be on or after the start date.");
      if (length > MAX_RENTAL_DAYS) {
        return stop(client, res, 400, `Rentals can be up to ${MAX_RENTAL_DAYS} days long.`);
      }
      if (days_ahead > MAX_DAYS_AHEAD) {
        return stop(client, res, 400, `You can reserve up to ${MAX_DAYS_AHEAD} days in advance.`);
      }

      // Two date ranges overlap when each one starts before the other one ends
      const overlap = await client.query(
        `SELECT 1 FROM transactions
         WHERE listing_id = $1 AND type = 'rent' AND status = 'completed'
           AND start_date <= $3::date AND end_date >= $2::date
         LIMIT 1`,
        [listing.id, start_date, end_date]
      );
      if (overlap.rows.length > 0) {
        return stop(client, res, 409, "Someone already reserved some of those dates. Please pick different dates.");
      }

      const inserted = await client.query(
        `INSERT INTO transactions (buyer_id, seller_id, listing_id, type, price, start_date, end_date)
         VALUES ($1, $2, $3, 'rent', $4, $5, $6)
         RETURNING id, type, price, date, start_date, end_date`,
        [buyer_id, listing.seller_id, listing.id, listing.price, start_date, end_date]
      );
      saved = inserted.rows[0];
    } else {
      const inserted = await client.query(
        `INSERT INTO transactions (buyer_id, seller_id, listing_id, type, price)
         VALUES ($1, $2, $3, 'buy', $4)
         RETURNING id, type, price, date`,
        [buyer_id, listing.seller_id, listing.id, listing.price]
      );
      saved = inserted.rows[0];
      await client.query("UPDATE listings SET status = 'unavailable' WHERE id = $1", [listing.id]);
    }

    await client.query("COMMIT");
    res.status(201).json({ transaction: saved });
  } catch (err) {
    await client.query("ROLLBACK");
    if (err.code === "23503") {
      return res.status(401).json({ error: "We couldn't find your account. Please log in again." });
    }
    console.error(err);
    res.status(500).json({ error: "Something went wrong completing your order." });
  } finally {
    client.release();
  }
});

// GET /api/users/:id/closet - everything this user has bought or rented, newest first.
// Cancelled and returned transactions stay here as part of the buyer's history.
router.get("/users/:id/closet", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${TRANSACTION_COLUMNS},
              sellers.username AS seller_username, sellers.email AS seller_email
       FROM transactions
       JOIN listings ON transactions.listing_id = listings.id
       JOIN users AS sellers ON transactions.seller_id = sellers.id
       WHERE transactions.buyer_id = $1
       ORDER BY transactions.date DESC`,
      [req.params.id]
    );
    res.json({ listings: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not load your closet." });
  }
});

// GET /api/users/:id/sales - this user's items that are currently sold, or rented out / reserved
// (cancelled and returned ones are skipped, since the item is back in their Listings tab)
router.get("/users/:id/sales", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${TRANSACTION_COLUMNS},
              buyers.username AS buyer_username, buyers.email AS buyer_email
       FROM transactions
       JOIN listings ON transactions.listing_id = listings.id
       JOIN users AS buyers ON transactions.buyer_id = buyers.id
       WHERE transactions.seller_id = $1 AND transactions.status = 'completed'
       ORDER BY COALESCE(transactions.start_date, transactions.date::date) DESC`,
      [req.params.id]
    );
    res.json({ listings: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not load your sold items." });
  }
});

// Loads and locks a transaction so two actions on it can't happen at the same moment
async function lockTransaction(client, id) {
  const found = await client.query(
    `SELECT id, buyer_id, seller_id, listing_id, type, status,
            (start_date <= CURRENT_DATE) AS started
     FROM transactions WHERE id = $1 FOR UPDATE`,
    [id]
  );
  return found.rows[0];
}

// POST /api/transactions/:id/cancel - the buyer or seller cancels (for example after meeting up)
// Body: { user_id }. A cancelled purchase puts the SAME listing back on the feed.
// A cancelled rental frees up its dates on the calendar.
// The transaction row is kept, so it stays in the buyer's Closet marked Cancelled.
router.post("/transactions/:id/cancel", async (req, res) => {
  const { user_id } = req.body;
  if (!isId(user_id)) {
    return res.status(401).json({ error: "You must be logged in to cancel." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const t = await lockTransaction(client, req.params.id);

    if (!t) return stop(client, res, 404, "Transaction not found.");
    if (t.buyer_id !== Number(user_id) && t.seller_id !== Number(user_id)) {
      return stop(client, res, 403, "Only the buyer or the seller can cancel this.");
    }
    if (t.status === "cancelled") return stop(client, res, 409, "This was already cancelled.");
    if (t.status === "returned") return stop(client, res, 409, "This rental was already returned, so it can't be cancelled.");

    await client.query(
      "UPDATE transactions SET status = 'cancelled', cancelled_at = NOW(), cancelled_by = $1 WHERE id = $2",
      [user_id, t.id]
    );
    if (t.type === "buy") {
      // Only reopen the listing if it is still the sold one (not removed by the seller)
      await client.query("UPDATE listings SET status = 'available' WHERE id = $1 AND status = 'unavailable'", [t.listing_id]);
    }

    await client.query("COMMIT");
    res.json({ ok: true, listing_id: t.listing_id });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error(err);
    res.status(500).json({ error: "Something went wrong cancelling the transaction." });
  } finally {
    client.release();
  }
});

// POST /api/transactions/:id/return - the owner marks a rented item as returned
// Body: { user_id }. Frees the rest of the rental's dates so the item can be rented again.
// The rental stays in the renter's Closet marked Returned.
router.post("/transactions/:id/return", async (req, res) => {
  const { user_id } = req.body;
  if (!isId(user_id)) {
    return res.status(401).json({ error: "You must be logged in to do that." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const t = await lockTransaction(client, req.params.id);

    if (!t) return stop(client, res, 404, "Rental not found.");
    if (t.type !== "rent") return stop(client, res, 400, "Only rented items can be marked as returned.");
    if (t.seller_id !== Number(user_id)) {
      return stop(client, res, 403, "Only the item's owner can mark it as returned.");
    }
    if (t.status === "returned") return stop(client, res, 409, "This rental was already marked as returned.");
    if (t.status === "cancelled") return stop(client, res, 409, "This rental was cancelled.");
    if (!t.started) {
      return stop(client, res, 400, "This rental hasn't started yet. Cancel it instead if it isn't happening.");
    }

    await client.query("UPDATE transactions SET status = 'returned', returned_at = NOW() WHERE id = $1", [t.id]);
    await client.query("COMMIT");
    res.json({ ok: true, listing_id: t.listing_id });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error(err);
    res.status(500).json({ error: "Something went wrong marking it as returned." });
  } finally {
    client.release();
  }
});

export default router;
