import { useState } from "react";
import { useNavigate } from "react-router-dom";

export const CATEGORIES = [
  "Dress", "Top", "Jeans", "Skirt", "Pants", "Suits", "Outerwear",
  "Athletic", "Shoes", "Bags & Purses", "Accessories",
];
export const SIZES = ["XS", "S", "M", "L", "XL"];
export const CONDITIONS = ["New", "Good", "Fair"];
export const MAX_PHOTOS = 5;
export const MAX_TITLE = 80;
export const MAX_DESCRIPTION = 1000;
export const MAX_PRICE = 10000;

// Checks the form before sending it, so mistakes get a clear message right away.
// The server checks the same rules again, in case someone skips the form.
export function checkListing(values, photos) {
  const title = values.title.trim();
  const price = String(values.price).trim();
  if (!title) return "Please give your listing a title.";
  if (title.length > MAX_TITLE) return `Title must be ${MAX_TITLE} characters or less.`;
  if (values.description.length > MAX_DESCRIPTION) return `Description must be ${MAX_DESCRIPTION} characters or less.`;
  if (!price) return "Please enter a price.";
  if (Number.isNaN(Number(price))) return "Price must be a number.";
  if (Number(price) <= 0) return "Price must be more than $0.";
  if (Number(price) > MAX_PRICE) return `Price can't be more than $${MAX_PRICE.toLocaleString()}.`;
  if (!/^\d+(\.\d{1,2})?$/.test(price)) return "Price can only have cents (2 decimal places).";
  if (photos.length === 0) return "Please add at least 1 photo.";
  return null;
}

const EMPTY = {
  title: "",
  description: "",
  category: "Dress",
  size: "M",
  condition: "Good",
  price: "",
  listing_type: "sell",
};

// Shared by the New Listing and Edit Listing pages.
// onSubmit(values) should return an error message, or null if it worked.
export default function ListingForm({ initial, onSubmit, onDone, heading, subheading, submitLabel, successMessage }) {
  const { photo_urls: initialPhotos, ...initialValues } = initial || {};
  const [values, setValues] = useState({ ...EMPTY, ...initialValues });
  const [photos, setPhotos] = useState(initialPhotos || []);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const navigate = useNavigate();

  const set = (field) => (e) => setValues({ ...values, [field]: e.target.value });

  // Show a price mistake right away, as soon as something is typed in the price box
  const typedPrice = String(values.price).trim();
  const priceProblem =
    typedPrice === "" ? ""
      : Number.isNaN(Number(typedPrice)) ? "Price must be a number."
        : Number(typedPrice) <= 0 ? "Price must be more than $0."
          : Number(typedPrice) > MAX_PRICE ? `Price can't be more than $${MAX_PRICE.toLocaleString()}.`
            : "";

  async function handleFiles(e) {
    const files = Array.from(e.target.files);
    e.target.value = ""; // lets the same file be picked again later
    if (files.length === 0) return;

    if (photos.length + files.length > MAX_PHOTOS) {
      setError(`You can add up to ${MAX_PHOTOS} photos per listing.`);
      return;
    }

    setError("");
    setUploading(true);
    const formData = new FormData();
    files.forEach((file) => formData.append("photos", file));

    try {
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) setError(data.error);
      else setPhotos([...photos, ...data.urls]);
    } catch (err) {
      setError("Could not upload photos. Make sure the backend is running, then try again.");
    }
    setUploading(false);
  }

  function removePhoto(index) {
    setPhotos(photos.filter((_, i) => i !== index));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (uploading) {
      setError("Please wait for your photos to finish uploading.");
      return;
    }
    const mistake = checkListing(values, photos);
    if (mistake) {
      setError(mistake);
      return;
    }

    let problem;
    try {
      problem = await onSubmit({ ...values, title: values.title.trim(), photo_urls: photos });
    } catch (err) {
      problem = "Could not reach the server. Make sure the backend is running.";
    }
    if (problem) {
      setError(problem);
      return;
    }
    setSuccess(true);
    setTimeout(onDone, 1200);
  }

  if (success) {
    return (
      <div className="form-card">
        <p style={{ color: "#2d7a3e", fontWeight: 600 }}>✅ {successMessage}</p>
      </div>
    );
  }

  return (
    <div>
      <h2 className="page-title">{heading}</h2>
      <p className="page-subtitle">{subheading}</p>

      <form onSubmit={handleSubmit} className="form-card" noValidate>
        <label className="form-label">Photos (1 to {MAX_PHOTOS})</label>
        <div className="photo-grid">
          {photos.map((url, i) => (
            <div key={url + i} className="photo-thumb">
              <img src={url} alt={`Listing photo ${i + 1}`} />
              <button type="button" className="photo-remove" onClick={() => removePhoto(i)} aria-label="Remove photo">✕</button>
              {i === 0 && <span className="photo-cover">Cover</span>}
            </div>
          ))}
          {photos.length < MAX_PHOTOS && (
            <label className="photo-add">
              {uploading ? "Uploading..." : "+ Add photos"}
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handleFiles}
                disabled={uploading}
                style={{ display: "none" }}
              />
            </label>
          )}
        </div>

        <label className="form-label">Listing Title</label>
        <input
          className="pop-input"
          placeholder="e.g. Vintage 90s Levi's Jacket"
          value={values.title}
          onChange={set("title")}
          maxLength={MAX_TITLE}
        />

        <label className="form-label">Description</label>
        <textarea
          className="pop-input"
          rows={4}
          placeholder="Add size specs, condition flaws, meetup details..."
          value={values.description}
          onChange={set("description")}
          maxLength={MAX_DESCRIPTION}
        />
        <span className="char-count">{values.description.length}/{MAX_DESCRIPTION}</span>

        <div className="form-row">
          <div>
            <label className="form-label">Category</label>
            <select className="pop-input" value={values.category} onChange={set("category")}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="form-label">Size</label>
            <select className="pop-input" value={values.size} onChange={set("size")}>
              {SIZES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
        </div>

        <div className="form-row">
          <div>
            <label className="form-label">Condition</label>
            <select className="pop-input" value={values.condition} onChange={set("condition")}>
              {CONDITIONS.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="form-label">
              {values.listing_type === "rent" ? "Price per rental ($)" : "Price ($)"}
            </label>
            <input
              type="number"
              step="0.01"
              placeholder="45"
              value={values.price}
              onChange={set("price")}
              aria-invalid={Boolean(priceProblem)}
              className={`pop-input ${priceProblem ? "input-error" : ""}`}
            />
            {priceProblem && <p className="field-error">{priceProblem}</p>}
          </div>
        </div>

        <label className="form-label">Listing Type</label>
        <select className="pop-input" value={values.listing_type} onChange={set("listing_type")}>
          <option value="sell">Buy (I'm selling this)</option>
          <option value="rent">Rent (I'm renting this out)</option>
        </select>
        {values.listing_type === "rent" && (
          <p className="form-hint">
            Renters pick their dates on a calendar (up to 14 days per rental) and pay you this price once per rental.
          </p>
        )}

        <div style={{ display: "flex", gap: "0.75rem", marginTop: "0.5rem" }}>
          <button type="button" className="btn-outline" onClick={() => navigate(-1)}>Cancel</button>
          <button type="submit" className="btn-coral" disabled={uploading}>{submitLabel}</button>
        </div>
        {error && <p className="error-text">{error}</p>}
      </form>
    </div>
  );
}
