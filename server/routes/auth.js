import express from "express";
import bcrypt from "bcryptjs";
import { pool } from "../db.js";

const router = express.Router();

const USERNAME_RULE = /^[a-zA-Z0-9_.]{3,20}$/;
const EMAIL_RULE = /^[^\s@]+@depauw\.edu$/i;
const MIN_PASSWORD = 8;

// Passwords are stored as bcrypt hashes, never as the password itself
const isHashed = (value) => typeof value === "string" && value.startsWith("$2");

// POST /api/signup
router.post("/signup", async (req, res) => {
  const username = String(req.body.username || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");

  if (!username || !email || !password) {
    return res.status(400).json({ error: "Please fill in your username, email, and password." });
  }
  if (!USERNAME_RULE.test(username)) {
    return res.status(400).json({ error: "Usernames must be 3 to 20 characters: letters, numbers, periods, or underscores." });
  }
  if (!EMAIL_RULE.test(email)) {
    return res.status(400).json({ error: "You must sign up with a valid @depauw.edu email." });
  }
  if (password.length < MIN_PASSWORD) {
    return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD} characters.` });
  }

  try {
    const existing = await pool.query(
      "SELECT LOWER(email) = $1 AS same_email FROM users WHERE LOWER(email) = $1 OR LOWER(username) = LOWER($2)",
      [email, username]
    );
    if (existing.rows.length > 0) {
      const message = existing.rows.some((r) => r.same_email)
        ? "An account with that email already exists. Try logging in instead."
        : "That username is taken. Please choose another one.";
      return res.status(400).json({ error: message });
    }

    const hash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      "INSERT INTO users (username, email, password) VALUES ($1, $2, $3) RETURNING id, username, email, bio",
      [username, email, hash]
    );
    res.status(201).json({ user: result.rows[0] });
  } catch (err) {
    if (err.code === "23505") {
      return res.status(400).json({ error: "That username or email is already taken." });
    }
    console.error(err);
    res.status(500).json({ error: "Something went wrong creating your account." });
  }
});

// POST /api/login
// A wrong email and a wrong password get the same message, so it doesn't reveal which accounts exist.
router.post("/login", async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");

  if (!email || !password) {
    return res.status(400).json({ error: "Please enter your email and password." });
  }

  try {
    const result = await pool.query("SELECT * FROM users WHERE LOWER(email) = $1", [email]);
    const user = result.rows[0];

    let ok = false;
    if (user && isHashed(user.password)) {
      ok = await bcrypt.compare(password, user.password);
    } else if (user && user.password === password) {
      // Accounts made before passwords were hashed: let them in once, then store a hash instead
      ok = true;
      await pool.query("UPDATE users SET password = $1 WHERE id = $2", [await bcrypt.hash(password, 10), user.id]);
    }

    if (!ok) {
      return res.status(401).json({ error: "Incorrect email or password." });
    }
    res.json({ user: { id: user.id, username: user.username, email: user.email, bio: user.bio } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Something went wrong logging in." });
  }
});

export default router;
