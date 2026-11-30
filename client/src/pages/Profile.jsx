import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import ListingCard from "../components/ListingCard.jsx";
import { initials, formatDate, formatPrice, formatRange, rentalPhase } from "../format.js";

const PHASE_LABELS = { upcoming: "Upcoming", active: "Renting now", overdue: "Return due" };

// What happened, for a card in My Closet
function closetNote(l) {
  const ending =
    l.transaction_status === "cancelled" ? ` · Cancelled ${formatDate(l.cancelled_at)}`
      : l.transaction_status === "returned" ? ` · Returned ${formatDate(l.returned_at)}`
        : l.transaction_type === "rent" && l.start_date ? ` · ${PHASE_LABELS[rentalPhase(l, l.today)]}`
          : "";
  if (l.transaction_type === "rent" && l.start_date) {
    return `Rented ${formatRange(l.start_date, l.end_date)} · ${formatPrice(l.paid_price)}${ending}`;
  }
  return `${l.transaction_type === "rent" ? "Rented" : "Bought"} ${formatDate(l.transaction_date)} · ${formatPrice(l.paid_price)}${ending}`;
}

// Who has it, for a card in the seller's "Sold and rented out" section
function soldNote(l) {
  if (l.transaction_type === "rent" && l.start_date) {
    return `Rented to @${l.buyer_username} · ${formatRange(l.start_date, l.end_date)} · ${PHASE_LABELS[rentalPhase(l, l.today)]}`;
  }
  return `Sold to @${l.buyer_username} · ${formatDate(l.transaction_date)}`;
}

const TABS = [
  { key: "listings", label: "Listings" },
  { key: "liked", label: "Liked" },
  { key: "closet", label: "My Closet" },
  { key: "sold", label: "Sold & Rented" },
];
const MAX_BIO = 200;

export default function Profile({ user, onUserUpdate }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.some((t) => t.key === searchParams.get("tab")) ? searchParams.get("tab") : "listings";

  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [editingBio, setEditingBio] = useState(false);
  const [bioDraft, setBioDraft] = useState(user.bio || "");
  const [bioError, setBioError] = useState("");

  const navigate = useNavigate();
  const open = (l) => navigate(`/listings/${l.id}`);

  // Load the right list each time the tab changes, so it is always up to date
  useEffect(() => {
    async function load() {
      setLoading(true);
      setError("");
      setListings([]);
      try {
        const path = { listings: "listings", liked: "wishlist", closet: "closet", sold: "sales" }[tab];
        const res = await fetch(`/api/users/${user.id}/${path}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setListings(data.listings);
      } catch (err) {
        setError(err.message && err.message !== "Failed to fetch" ? err.message : "Could not reach the server. Make sure the backend is running.");
      }
      setLoading(false);
    }
    load();
  }, [tab, user.id]);

  async function handleDelete(listing) {
    const sure = window.confirm(`Delete "${listing.title || listing.category}"? It will be removed from the feed. Anyone who liked it will still see it as Not available.`);
    if (!sure) return;

    try {
      const res = await fetch(`/api/listings/${listing.id}?seller_id=${user.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error);
        return;
      }
      setListings(listings.filter((l) => l.id !== listing.id));
    } catch (err) {
      setError("Could not reach the server. Make sure the backend is running.");
    }
  }

  async function handleUnlike(listing) {
    const res = await fetch("/api/wishlist/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: user.id, listing_id: listing.id }),
    });
    if (res.ok) setListings(listings.filter((l) => l.id !== listing.id));
  }

  async function saveBio() {
    setBioError("");
    let res, data;
    try {
      res = await fetch(`/api/users/${user.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: user.id, bio: bioDraft }),
      });
      data = await res.json();
    } catch (err) {
      setBioError("Could not reach the server. Make sure the backend is running.");
      return;
    }
    if (!res.ok) {
      setBioError(data.error);
      return;
    }
    onUserUpdate(data.user);
    setEditingBio(false);
  }

  const emptyMessage = {
    listings: "You don't have anything for sale or rent right now. Click Post to add a listing.",
    liked: "Nothing saved yet. Tap the heart on a listing in the feed to save it here.",
    closet: "Nothing here yet. Items you buy or rent on Pop will show up in your Closet.",
    sold: "Nothing sold or rented out right now. When someone buys or reserves one of your items, it shows up here.",
  }[tab];

  return (
    <div>
      <div className="profile-card">
        <div className="profile-left">
          <span className="avatar-circle large">{initials(user.username)}</span>
          <div>
            <p className="profile-name">{user.username}</p>
            <p className="profile-handle">@{user.username} &middot; {user.email}</p>
            {editingBio ? (
              <div className="bio-editor">
                <textarea
                  className="pop-input"
                  rows={2}
                  maxLength={MAX_BIO}
                  value={bioDraft}
                  onChange={(e) => setBioDraft(e.target.value)}
                  placeholder="Tell buyers a little about you, like when you're free to meet."
                />
                <span className="bio-count">{bioDraft.length}/{MAX_BIO}</span>
                {bioError && <p className="error-text">{bioError}</p>}
              </div>
            ) : (
              <p className="profile-bio">{user.bio || "Add a bio to let buyers know how to reach you!"}</p>
            )}
          </div>
        </div>
        {editingBio ? (
          <div className="detail-buttons">
            <button className="btn-coral" onClick={saveBio}>Save</button>
            <button className="btn-outline" onClick={() => { setEditingBio(false); setBioDraft(user.bio || ""); setBioError(""); }}>
              Cancel
            </button>
          </div>
        ) : (
          <button className="btn-outline" onClick={() => setEditingBio(true)}>Edit profile</button>
        )}
      </div>

      <div className="profile-tabs">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setSearchParams(t.key === "listings" ? {} : { tab: t.key })}
            className={`profile-tab ${tab === t.key ? "active" : ""}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading && <p>Loading...</p>}
      {error && <p className="error-text">{error}</p>}
      {tab === "sold" && !loading && listings.length > 0 && (
        <p className="page-subtitle">Open an item to see who has it, mark a rental as returned, or cancel.</p>
      )}
      {!loading && !error && listings.length === 0 && <p className="page-subtitle">{emptyMessage}</p>}

      <div className="feed-grid">
        {listings.map((l) => {
          if (tab === "listings") {
            return (
              <ListingCard
                key={l.id}
                listing={l}
                showSeller={false}
                onOpen={open}
                onEdit={() => navigate(`/edit-listing/${l.id}`)}
                onDelete={handleDelete}
              />
            );
          }
          if (tab === "liked") {
            return <ListingCard key={l.id} listing={l} onOpen={open} onToggleLike={handleUnlike} />;
          }
          if (tab === "sold") {
            return (
              <ListingCard
                key={l.transaction_id}
                listing={l}
                showSeller={false}
                onOpen={open}
                note={soldNote(l)}
                showRentalStatus={false}
              />
            );
          }
          return (
            <ListingCard
              key={l.transaction_id}
              listing={l}
              onOpen={open}
              note={closetNote(l)}
              showRentalStatus={false}
            />
          );
        })}
      </div>

    </div>
  );
}
