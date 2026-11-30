import express from "express";
import { pool } from "../db.js";
import { LISTING_FIELDS, checkIdParam, isId } from "../shared.js";

const router = express.Router();
router.param("id", checkIdParam);

// POST /api/wishlist/toggle - heart or un-heart a listing
router.post("/wishlist/toggle", async (req, res) => {
  const { user_id, listing_id } = req.body;

  if (!isId(user_id)) {
    return res.status(401).json({ error: "You must be logged in to save listings." });
  }
  if (!isId(listing_id)) {
    return res.status(400).json({ error: "That listing doesn't exist." });
  }

  try {
    const existing = await pool.query(
      "SELECT id FROM wishlist WHERE user_id = $1 AND listing_id = $2",
      [user_id, listing_id]
    );

    if (existing.rows.length > 0) {
      await pool.query("DELETE FROM wishlist WHERE id = $1", [existing.rows[0].id]);
      return res.json({ liked: false });
    }

    // Unliking (above) always works, but you can't newly like a removed listing or your own
    const listing = await pool.query("SELECT status, seller_id FROM listings WHERE id = $1", [listing_id]);
    if (listing.rows.length === 0 || listing.rows[0].status === "removed") {
      return res.status(404).json({ error: "This listing is no longer available." });
    }
    if (listing.rows[0].seller_id === Number(user_id)) {
      return res.status(400).json({ error: "You can't like your own listing." });
    }

    await pool.query("INSERT INTO wishlist (user_id, listing_id) VALUES ($1, $2)", [user_id, listing_id]);
    res.json({ liked: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not update your wishlist." });
  }
});

// GET /api/users/:id/wishlist - everything a user has hearted, most recently liked first
router.get("/users/:id/wishlist", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${LISTING_FIELDS},
              users.username AS seller_username, users.email AS seller_email,
              TRUE AS liked
       FROM wishlist
       JOIN listings ON wishlist.listing_id = listings.id
       JOIN users ON listings.seller_id = users.id
       WHERE wishlist.user_id = $1
       ORDER BY wishlist.id DESC`,
      [req.params.id]
    );
    res.json({ listings: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not load your wishlist." });
  }
});

export default router;
