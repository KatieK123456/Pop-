import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import authRoutes from "./routes/auth.js";
import listingRoutes from "./routes/listings.js";
import wishlistRoutes from "./routes/wishlist.js";
import uploadRoutes from "./routes/upload.js";
import transactionRoutes from "./routes/transactions.js";
import userRoutes from "./routes/users.js";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json({ limit: "100kb" }));

app.use("/api", authRoutes);
app.use("/api", listingRoutes);
app.use("/api", wishlistRoutes);
app.use("/api", uploadRoutes);
app.use("/api", transactionRoutes);
app.use("/api", userRoutes);

app.get("/api/health", (req, res) => {
  res.json({ status: "Pop server is running" });
});

// Any /api address that doesn't exist
app.use("/api", (req, res) => {
  res.status(404).json({ error: "We couldn't find that page." });
});

// Last line of defense: anything that goes wrong still gets a clear JSON message
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "The request wasn't formatted correctly." });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ error: "That request was too large." });
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong on our end. Please try again." });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`Pop server listening on http://localhost:${PORT}`);
});
