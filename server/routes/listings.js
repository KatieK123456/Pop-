import express from "express";
import { pool } from "../db.js";
import { LISTING_FIELDS, checkIdParam, isId, validateListing } from "../shared.js";

const router = express.Router();
router.param("id", checkIdParam);

// GET /api/listings - available listings, newest first, with optional filters
// Query params: category, size, min_price, max_price, listing_type, user_id (to mark which are liked)
router.get("/listings", async (req, res) => {
  const { category, size, min_price, max_price, listing_type, user_id } = req.query;

  const minPrice = min_price === undefined || min_price === "" ? null : Number(min_price);
  const maxPrice = max_price === undefined || max_price === "" ? null : Number(max_price);
  if ((minPrice !== null && (Number.isNaN(minPrice) || minPrice < 0)) ||
      (maxPrice !== null && (Number.isNaN(maxPrice) || maxPrice < 0))) {
    return res.status(400).json({ error: "Prices in the filters must be $0 or more." });
  }
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    return res.status(400).json({ error: "Min price can't be more than max price." });
  }

  const params = [];
  const add = (value) => {
    params.push(value);
    return `$${params.length}`;
  };

  let likedSelect = "FALSE AS liked";
  if (isId(user_id)) {
    const p = add(user_id);
    likedSelect = `EXISTS (SELECT 1 FROM wishlist WHERE wishlist.listing_id = listings.id AND wishlist.user_id = ${p}) AS liked`;
  }

  const where = ["listings.status = 'available'"];
  if (category) where.push(`listings.category = ${add(category)}`);
  if (size) where.push(`listings.size = ${add(size)}`);
  if (listing_type) where.push(`listings.listing_type = ${add(listing_type)}`);
  if (minPrice !== null) where.push(`listings.price >= ${add(minPrice)}`);
  if (maxPrice !== null) where.push(`listings.price <= ${add(maxPrice)}`);

  try {
    const result = await pool.query(
      `SELECT ${LISTING_FIELDS}, users.username AS seller_username, users.email AS seller_email, ${likedSelect}
       FROM listings
       JOIN users ON listings.seller_id = users.id
       WHERE ${where.join(" AND ")}
       ORDER BY listings.created_at DESC`,
      params
    );
    res.json({ listings: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not load listings." });
  }
});

// GET /api/listings/:id?user_id=2 - one listing (detail page and edit form)
// Also returns:
//   today        - today's date, so the rental calendar and the server agree
//   booked       - for rent listings, the date ranges already reserved (no names, anyone can see)
//   rentals      - for rent listings, reservations this user is part of (as the renter or the owner)
//   transaction  - for buy listings, the sale if this user was the buyer or the seller
router.get("/listings/:id", async (req, res) => {
  const { user_id } = req.query;
  const viewer = isId(user_id) ? Number(user_id) : null;

  try {
    const result = await pool.query(
      `SELECT ${LISTING_FIELDS}, users.username AS seller_username, users.email AS seller_email,
              CURRENT_DATE::text AS today
       FROM listings
       JOIN users ON listings.seller_id = users.id
       WHERE listings.id = $1`,
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Listing not found." });
    }
    const { today, ...listing } = result.rows[0];
    listing.liked = false;
    let transaction = null;
    let booked = [];
    let rentals = [];

    if (listing.listing_type === "rent") {
      const taken = await pool.query(
        `SELECT start_date, end_date FROM transactions
         WHERE listing_id = $1 AND type = 'rent' AND status = 'completed' AND end_date >= CURRENT_DATE
         ORDER BY start_date`,
        [listing.id]
      );
      booked = taken.rows;
    }

    if (viewer) {
      const liked = await pool.query(
        "SELECT 1 FROM wishlist WHERE user_id = $1 AND listing_id = $2",
        [viewer, listing.id]
      );
      listing.liked = liked.rows.length > 0;

      if (listing.listing_type === "rent") {
        // Only the renter and the owner see who reserved which dates
        const mine = await pool.query(
          `SELECT transactions.id, transactions.buyer_id, transactions.start_date, transactions.end_date,
                  COALESCE(transactions.price, $3) AS price,
                  renters.username AS buyer_username, renters.email AS buyer_email
           FROM transactions
           JOIN users AS renters ON transactions.buyer_id = renters.id
           WHERE transactions.listing_id = $1 AND transactions.type = 'rent'
             AND transactions.status = 'completed'
             AND (transactions.buyer_id = $2 OR transactions.seller_id = $2)
           ORDER BY transactions.start_date`,
          [listing.id, viewer, listing.price]
        );
        rentals = mine.rows;
      } else {
        // Only the buyer and the seller see who bought it (cancelled sales are skipped)
        const sale = await pool.query(
          `SELECT transactions.id, transactions.type, transactions.date, transactions.buyer_id,
                  COALESCE(transactions.price, $3) AS price,
                  buyers.username AS buyer_username, buyers.email AS buyer_email
           FROM transactions
           JOIN users AS buyers ON transactions.buyer_id = buyers.id
           WHERE transactions.listing_id = $1 AND transactions.type = 'buy'
             AND transactions.status = 'completed'
             AND (transactions.buyer_id = $2 OR transactions.seller_id = $2)
           ORDER BY transactions.date DESC
           LIMIT 1`,
          [listing.id, viewer, listing.price]
        );
        transaction = sale.rows[0] || null;
      }
    }

    res.json({ listing, transaction, booked, rentals, today });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not load that listing." });
  }
});

// POST /api/listings - create a new listing
router.post("/listings", async (req, res) => {
  const { seller_id, title, description, category, size, price, condition, listing_type, photo_urls } = req.body;

  if (!isId(seller_id)) {
    return res.status(401).json({ error: "You must be logged in to post a listing." });
  }
  const problem = validateListing(req.body);
  if (problem) return res.status(400).json({ error: problem });

  try {
    const result = await pool.query(
      `INSERT INTO listings
         (seller_id, title, description, category, size, price, condition, listing_type, photo_url, photo_urls)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [seller_id, title.trim(), (description || "").trim(), category, size, Number(price), condition,
        listing_type, photo_urls[0], photo_urls]
    );
    res.status(201).json({ id: result.rows[0].id });
  } catch (err) {
    if (err.code === "23503") {
      return res.status(401).json({ error: "We couldn't find your account. Please log in again." });
    }
    console.error(err);
    res.status(500).json({ error: "Something went wrong saving your listing." });
  }
});

// Number of rentals on this listing that haven't been returned or cancelled yet
async function openRentals(listingId) {
  const result = await pool.query(
    "SELECT COUNT(*)::int AS n FROM transactions WHERE listing_id = $1 AND type = 'rent' AND status = 'completed'",
    [listingId]
  );
  return result.rows[0].n;
}

// PUT /api/listings/:id - edit a listing (only its seller can)
router.put("/listings/:id", async (req, res) => {
  const { seller_id, title, description, category, size, price, condition, listing_type, photo_urls } = req.body;

  if (!isId(seller_id)) {
    return res.status(401).json({ error: "You must be logged in to edit a listing." });
  }
  const problem = validateListing(req.body);
  if (problem) return res.status(400).json({ error: problem });

  try {
    const existing = await pool.query("SELECT seller_id, status, listing_type FROM listings WHERE id = $1", [req.params.id]);
    if (existing.rows.length === 0 || existing.rows[0].status === "removed") {
      return res.status(404).json({ error: "Listing not found." });
    }
    const current = existing.rows[0];
    if (current.seller_id !== Number(seller_id)) {
      return res.status(403).json({ error: "You can only edit your own listings." });
    }
    if (current.status !== "available") {
      return res.status(400).json({ error: "This item has already been bought, so it can't be edited." });
    }
    if (current.listing_type === "rent" && listing_type !== "rent" && (await openRentals(req.params.id)) > 0) {
      return res.status(400).json({
        error: "This item has upcoming rentals, so it can't be changed to Buy until they're returned or cancelled.",
      });
    }

    await pool.query(
      `UPDATE listings
       SET title = $1, description = $2, category = $3, size = $4, price = $5,
           condition = $6, listing_type = $7, photo_url = $8, photo_urls = $9
       WHERE id = $10`,
      [title.trim(), (description || "").trim(), category, size, Number(price), condition, listing_type,
        photo_urls[0], photo_urls, req.params.id]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Something went wrong saving your changes." });
  }
});

// DELETE /api/listings/:id?seller_id=1 - remove a listing (only its seller can)
// This is a "soft delete": the listing is marked 'removed' instead of erased, so it leaves
// the feed and the seller's profile, but anyone who liked it still sees it as Not available.
router.delete("/listings/:id", async (req, res) => {
  const { seller_id } = req.query;
  if (!isId(seller_id)) {
    return res.status(401).json({ error: "You must be logged in to delete a listing." });
  }

  try {
    const existing = await pool.query("SELECT seller_id, status, listing_type FROM listings WHERE id = $1", [req.params.id]);
    if (existing.rows.length === 0 || existing.rows[0].status === "removed") {
      return res.status(404).json({ error: "Listing not found." });
    }
    const current = existing.rows[0];
    if (current.seller_id !== Number(seller_id)) {
      return res.status(403).json({ error: "You can only delete your own listings." });
    }
    // A bought item is part of someone's Closet, so it stays as is
    if (current.status !== "available") {
      return res.status(400).json({ error: "This item has already been bought, so it can't be deleted." });
    }
    if (current.listing_type === "rent" && (await openRentals(req.params.id)) > 0) {
      return res.status(400).json({
        error: "This item has rentals that haven't been returned or cancelled yet, so it can't be deleted.",
      });
    }

    await pool.query("UPDATE listings SET status = 'removed' WHERE id = $1", [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Something went wrong deleting the listing." });
  }
});

// GET /api/users/:id/listings - a user's current listings (for their profile)
router.get("/users/:id/listings", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${LISTING_FIELDS}, users.username AS seller_username, users.email AS seller_email, FALSE AS liked
       FROM listings
       JOIN users ON listings.seller_id = users.id
       WHERE listings.seller_id = $1 AND listings.status IN ('available', 'pending')
       ORDER BY listings.created_at DESC`,
      [req.params.id]
    );
    res.json({ listings: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not load your listings." });
  }
});

export default router;
