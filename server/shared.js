// Rules and SQL shared by several routes, so they stay the same everywhere.

export const CATEGORIES = [
  "Dress", "Top", "Jeans", "Skirt", "Pants", "Suits", "Outerwear",
  "Athletic", "Shoes", "Bags & Purses", "Accessories",
];
export const SIZES = ["XS", "S", "M", "L", "XL"];
export const CONDITIONS = ["New", "Good", "Fair"];
export const TYPES = ["sell", "rent"];

export const MAX_TITLE = 80;
export const MAX_DESCRIPTION = 1000;
export const MAX_PRICE = 10000;

// Rentals
export const MAX_RENTAL_DAYS = 14; // longest single rental
export const MAX_DAYS_AHEAD = 90; // how far in advance you can reserve

// True if value is a positive whole number (a valid database id)
export function isId(value) {
  return /^\d+$/.test(String(value ?? "")) && Number(value) > 0;
}

// Use on routes with :id, so /api/listings/abc gets a clear error instead of a crash
export function checkIdParam(req, res, next, id) {
  if (!isId(id)) {
    return res.status(404).json({ error: "We couldn't find that page." });
  }
  next();
}

// True if value looks like "2026-12-03" and is a real calendar date
export function isDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

// Returns an error message if the listing data is invalid, otherwise null
export function validateListing(body) {
  const { title, description, category, size, price, condition, listing_type, photo_urls } = body;
  const cleanTitle = typeof title === "string" ? title.trim() : "";

  if (!cleanTitle) return "Please give your listing a title.";
  if (cleanTitle.length > MAX_TITLE) return `Title must be ${MAX_TITLE} characters or less.`;
  if (description && String(description).length > MAX_DESCRIPTION) {
    return `Description must be ${MAX_DESCRIPTION} characters or less.`;
  }
  if (!CATEGORIES.includes(category)) return "Please choose a category from the list.";
  if (!SIZES.includes(size)) return "Please choose a size from the list.";
  if (!CONDITIONS.includes(condition)) return "Please choose a condition: New, Good, or Fair.";
  if (!TYPES.includes(listing_type)) return "Listing type must be Buy or Rent.";

  if (price === undefined || price === null || String(price).trim() === "") return "Please enter a price.";
  const numericPrice = Number(price);
  if (Number.isNaN(numericPrice)) return "Price must be a number.";
  if (numericPrice <= 0) return "Price must be more than $0.";
  if (numericPrice > MAX_PRICE) return `Price can't be more than $${MAX_PRICE.toLocaleString()}.`;
  if (Math.round(numericPrice * 100) !== numericPrice * 100) return "Price can only have cents (2 decimal places).";

  if (!Array.isArray(photo_urls) || photo_urls.length < 1) return "Please add at least 1 photo.";
  if (photo_urls.length > 5) return "You can add up to 5 photos.";
  if (!photo_urls.every((u) => typeof u === "string" && /^https?:\/\//.test(u))) {
    return "One of the photos didn't upload correctly. Remove it and try again.";
  }
  return null;
}

// Columns every listing response includes, plus seller info from the users table.
// rented_until: if a rental is happening today, the day it ends (otherwise null).
export const LISTING_FIELDS = `
  listings.id, listings.seller_id, listings.title, listings.description, listings.category,
  listings.size, listings.price, listings.condition, listings.listing_type,
  listings.status, listings.photo_url, listings.photo_urls, listings.created_at,
  (SELECT MAX(r.end_date) FROM transactions r
    WHERE r.listing_id = listings.id AND r.type = 'rent' AND r.status = 'completed'
      AND r.start_date <= CURRENT_DATE AND r.end_date >= CURRENT_DATE) AS rented_until`;
