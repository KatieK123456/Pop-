import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { optimized, photosOf } from "../components/ListingCard.jsx";
import RentalCalendar, { MAX_RENTAL_DAYS, nextAvailable } from "../components/RentalCalendar.jsx";
import {
  initials, formatDate, formatDay, formatPrice, formatRange, daysBetween, rentalPhase, timeAgo,
} from "../format.js";

const PHASE_LABELS = { upcoming: "Upcoming", active: "Renting now", overdue: "Return due" };

// The full page for one listing: photo gallery, details, seller, and the buy or rent checkout.
// Rent listings show a calendar of reserved dates, so students can reserve the dates they need.
export default function ListingDetail({ user }) {
  const { id } = useParams();
  const navigate = useNavigate();

  const [listing, setListing] = useState(null);
  const [transaction, setTransaction] = useState(null); // buy listings: the sale, for the buyer or seller
  const [booked, setBooked] = useState([]); // rent listings: reserved date ranges
  const [rentals, setRentals] = useState([]); // rent listings: reservations this user is part of
  const [today, setToday] = useState(null);
  const [error, setError] = useState("");
  const [photoIndex, setPhotoIndex] = useState(0);

  const [range, setRange] = useState(null); // dates the renter picked: { start, end }
  const [confirming, setConfirming] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [working, setWorking] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState(null); // success message after an action
  const [justBought, setJustBought] = useState(false);

  const load = useCallback(async () => {
    try {
      const query = user ? `?user_id=${user.id}` : "";
      const res = await fetch(`/api/listings/${id}${query}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error);
        return;
      }
      setListing(data.listing);
      setTransaction(data.transaction);
      setBooked(data.booked || []);
      setRentals(data.rentals || []);
      setToday(data.today);
    } catch (err) {
      setError("Could not reach the server. Make sure the backend is running.");
    }
  }, [id, user]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return (
      <div className="empty-state">
        <p className="error-text">{error}</p>
        <Link to="/" className="btn-outline">Back to feed</Link>
      </div>
    );
  }
  if (!listing) return <p>Loading listing...</p>;

  const photos = photosOf(listing);
  const isRent = listing.listing_type === "rent";
  const isMine = user && listing.seller_id === user.id;
  const available = listing.status === "available";
  const myReservations = rentals.filter((r) => user && r.buyer_id === user.id);
  const rangeReady = range && range.start && range.end;

  // Sends a POST and returns the response data, or shows the error and returns null
  async function post(url, body) {
    setWorking(true);
    setActionError("");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      setWorking(false);
      if (!res.ok) {
        setActionError(data.error);
        return null;
      }
      return data;
    } catch (err) {
      setWorking(false);
      setActionError("Could not reach the server. Make sure the backend is running.");
      return null;
    }
  }

  async function toggleLike() {
    if (!user) return navigate("/login");
    const data = await post("/api/wishlist/toggle", { user_id: user.id, listing_id: listing.id });
    if (data) setListing({ ...listing, liked: data.liked });
  }

  async function confirmCheckout() {
    const body = { buyer_id: user.id, agreed };
    if (isRent) Object.assign(body, { start_date: range.start, end_date: range.end });

    const data = await post(`/api/listings/${listing.id}/checkout`, body);
    if (!data) return;

    setConfirming(false);
    setAgreed(false);
    if (isRent) {
      setNotice({ kind: "reserved", start: range.start, end: range.end });
      setRange(null);
      load();
    } else {
      setListing({ ...listing, status: "unavailable" });
      setTransaction({ ...data.transaction, buyer_id: user.id });
      setJustBought(true);
    }
  }

  // Either the buyer or the seller can cancel. A cancelled purchase goes back on the feed;
  // a cancelled rental frees up its dates.
  async function cancel(t, what) {
    const sure = window.confirm(
      isRent
        ? `Cancel this ${what}? Those dates will open up on the calendar again. It will stay in the renter's Closet, marked Cancelled.`
        : `Cancel this ${what}? "${listing.title || listing.category}" will go back on the feed as available. ` +
          "It will stay in the buyer's Closet, marked Cancelled."
    );
    if (!sure) return;

    const data = await post(`/api/transactions/${t.id}/cancel`, { user_id: user.id });
    if (!data) return;
    setJustBought(false);
    setNotice({ kind: "cancelled" });
    load();
  }

  async function markReturned(r) {
    const sure = window.confirm(
      `Mark this as returned by @${r.buyer_username}? Any remaining reserved days open up again, ` +
        "and the rental stays in their Closet marked Returned."
    );
    if (!sure) return;
    const data = await post(`/api/transactions/${r.id}/return`, { user_id: user.id });
    if (!data) return;
    setNotice({ kind: "returned" });
    load();
  }

  async function handleDelete() {
    const sure = window.confirm(
      `Delete "${listing.title || listing.category}"? It will be removed from the feed. Anyone who liked it will still see it as Not available.`
    );
    if (!sure) return;
    try {
      const res = await fetch(`/api/listings/${listing.id}?seller_id=${user.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) setActionError(data.error);
      else navigate("/profile");
    } catch (err) {
      setActionError("Could not reach the server. Make sure the backend is running.");
    }
  }

  function closeConfirm() {
    setConfirming(false);
    setAgreed(false);
    setActionError("");
  }

  function startCheckout() {
    if (!user) return navigate("/login");
    setActionError("");
    setConfirming(true);
  }

  // ---------- Notices shown after an action ----------
  function renderNotice() {
    if (!notice) return null;
    if (notice.kind === "reserved") {
      return (
        <div className="success-box">
          <p className="success-title">Reserved!</p>
          <p>
            {formatRange(notice.start, notice.end)} is yours. Email <strong>@{listing.seller_username}</strong> at{" "}
            <a href={`mailto:${listing.seller_email}`}>{listing.seller_email}</a> to plan pickup on campus. You'll pay them
            in person.
          </p>
          <div className="detail-buttons">
            <button className="btn-coral" onClick={() => navigate("/profile?tab=closet")}>View my Closet</button>
          </div>
        </div>
      );
    }
    const text = {
      cancelled: isRent ? "Cancelled. Those dates are open on the calendar again." : "Cancelled. This item is back on the feed as available.",
      returned: "Marked as returned. Any remaining dates are open again, and it's ready for the next renter.",
    }[notice.kind];
    return <div className="status-box"><p>{text}</p></div>;
  }

  // ---------- Buy listings (same flow as Checkpoint 3) ----------
  function renderBuyActions() {
    if (justBought && transaction) {
      return (
        <div className="success-box">
          <p className="success-title">It's yours!</p>
          <p>
            Email <strong>@{listing.seller_username}</strong> at{" "}
            <a href={`mailto:${listing.seller_email}`}>{listing.seller_email}</a> to set up a time to meet on
            campus. You'll pay them in person.
          </p>
          <div className="detail-buttons">
            <button className="btn-coral" onClick={() => navigate("/profile?tab=closet")}>View my Closet</button>
            <button className="btn-outline" onClick={() => navigate("/")}>Back to feed</button>
          </div>
          <p className="cancel-hint">Changed your mind after meeting up? You can cancel below.</p>
          <div className="detail-buttons">
            <button className="btn-outline danger" disabled={working} onClick={() => cancel(transaction, "purchase")}>
              {working ? "Cancelling..." : "Cancel purchase"}
            </button>
          </div>
        </div>
      );
    }

    if (isMine) {
      if (available) {
        return (
          <div className="detail-buttons">
            <button className="btn-coral" onClick={() => navigate(`/edit-listing/${listing.id}`)}>Edit listing</button>
            <button className="btn-outline danger" onClick={handleDelete}>Delete</button>
          </div>
        );
      }
      if (!transaction) return <div className="status-box"><p>This item is no longer available.</p></div>;
      return (
        <div className="status-box">
          <p>
            Sold to <strong>@{transaction.buyer_username}</strong> on {formatDate(transaction.date)} for{" "}
            {formatPrice(transaction.price)}. Reach them at{" "}
            <a href={`mailto:${transaction.buyer_email}`}>{transaction.buyer_email}</a>.
          </p>
          <p className="cancel-hint">Didn't work out when you met up? Cancel to put it back on the feed.</p>
          <div className="detail-buttons">
            <button className="btn-outline danger" disabled={working} onClick={() => cancel(transaction, "sale")}>
              {working ? "Cancelling..." : "Cancel sale"}
            </button>
          </div>
        </div>
      );
    }

    if (!available) {
      if (transaction && user && transaction.buyer_id === user.id) {
        return (
          <div className="status-box">
            <p>
              You bought this on {formatDate(transaction.date)}. <Link to="/profile?tab=closet">See it in your Closet</Link>
            </p>
            <p className="cancel-hint">Didn't fit or looked different in person? You can cancel.</p>
            <div className="detail-buttons">
              <button className="btn-outline danger" disabled={working} onClick={() => cancel(transaction, "purchase")}>
                {working ? "Cancelling..." : "Cancel purchase"}
              </button>
            </div>
          </div>
        );
      }
      return <div className="status-box"><p>{removedText}</p></div>;
    }

    return (
      <div className="detail-buttons">
        <button className="btn-coral" onClick={startCheckout}>
          {user ? `Buy for ${formatPrice(listing.price)}` : "Log in to buy"}
        </button>
        {user && renderSave()}
      </div>
    );
  }

  // ---------- Rent listings: calendar, reservations, and returns ----------
  function renderRentActions() {
    if (!available) return <div className="status-box"><p>{removedText}</p></div>;

    const next = nextAvailable(booked, today);
    const availabilityText = !next
      ? "Fully reserved for the next few months."
      : next === today
        ? "Available to rent today."
        : `Rented right now. Next available ${formatDay(next)}.`;

    return (
      <div className="rent-panel">
        <div className="availability-row">
          <span className={`availability-dot ${next === today ? "open" : "busy"}`} />
          <span>{availabilityText}</span>
        </div>

        <RentalCalendar booked={booked} today={today} range={range} onChange={setRange} readOnly={isMine} />

        {!isMine && (
          <>
            <p className="range-summary">
              {!range
                ? `Tap your first day, then your last day (up to ${MAX_RENTAL_DAYS} days). Tap the same day twice for one day.`
                : !range.end
                  ? `Starts ${formatDay(range.start)}. Now tap your last day.`
                  : `${formatRange(range.start, range.end)} · ${daysBetween(range.start, range.end)} day${daysBetween(range.start, range.end) === 1 ? "" : "s"} · ${formatPrice(listing.price)}`}
            </p>
            <div className="detail-buttons">
              <button className="btn-coral" disabled={!rangeReady} onClick={startCheckout}>
                {user ? `Reserve for ${formatPrice(listing.price)}` : "Log in to reserve"}
              </button>
              {range && <button className="btn-outline" onClick={() => setRange(null)}>Clear dates</button>}
              {user && renderSave()}
            </div>
          </>
        )}

        {isMine && (
          <p className="range-summary">
            This is your listing, so you can't reserve it. Other students pick their dates on this calendar,
            and crossed-out days are already reserved.
          </p>
        )}

        {isMine && (
          <div className="detail-buttons">
            <button className="btn-coral" onClick={() => navigate(`/edit-listing/${listing.id}`)}>Edit listing</button>
            <button className="btn-outline danger" onClick={handleDelete}>Delete</button>
          </div>
        )}

        {isMine && (
          <div className="bookings">
            <p className="bookings-title">Reservations</p>
            {rentals.length === 0 && <p className="cancel-hint">No one has reserved this yet.</p>}
            {rentals.map((r) => {
              const phase = rentalPhase(r, today);
              return (
                <div key={r.id} className="booking-row">
                  <div>
                    <p className="booking-dates">{formatRange(r.start_date, r.end_date)}</p>
                    <p className="booking-who">
                      @{r.buyer_username} · <a href={`mailto:${r.buyer_email}`}>{r.buyer_email}</a>
                    </p>
                  </div>
                  <span className={`phase-tag ${phase}`}>{PHASE_LABELS[phase]}</span>
                  <div className="booking-actions">
                    {phase !== "upcoming" && (
                      <button className="btn-coral small" disabled={working} onClick={() => markReturned(r)}>
                        Mark returned
                      </button>
                    )}
                    <button className="btn-outline small danger" disabled={working} onClick={() => cancel(r, "rental")}>
                      Cancel
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!isMine && myReservations.length > 0 && (
          <div className="bookings">
            <p className="bookings-title">Your reservations</p>
            {myReservations.map((r) => {
              const phase = rentalPhase(r, today);
              return (
                <div key={r.id} className="booking-row">
                  <div>
                    <p className="booking-dates">{formatRange(r.start_date, r.end_date)}</p>
                    <p className="booking-who">{formatPrice(r.price)} · pay @{listing.seller_username} in person</p>
                  </div>
                  <span className={`phase-tag ${phase}`}>{PHASE_LABELS[phase]}</span>
                  <div className="booking-actions">
                    <button className="btn-outline small danger" disabled={working} onClick={() => cancel(r, "rental")}>
                      Cancel
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  const removedText =
    listing.status === "removed"
      ? "The seller removed this listing, but it stays in your Liked tab for inspiration."
      : "This item is no longer available.";

  function renderSave() {
    return (
      <button className={`btn-outline heart-pill ${listing.liked ? "liked" : ""}`} onClick={toggleLike}>
        {listing.liked ? "♥ Saved" : "♡ Save"}
      </button>
    );
  }

  return (
    <div>
      <button className="back-link" onClick={() => navigate(-1)}>← Back</button>

      <div className="detail-layout">
        <div className="detail-gallery">
          {photos.length > 0 ? (
            <img
              src={optimized(photos[photoIndex], 1000)}
              alt={listing.title || listing.category}
              className={`detail-photo ${available ? "" : "faded"}`}
            />
          ) : (
            <div className="detail-photo placeholder" />
          )}
          {photos.length > 1 && (
            <div className="detail-thumbs">
              {photos.map((url, i) => (
                <button
                  key={url}
                  className={`detail-thumb ${i === photoIndex ? "active" : ""}`}
                  onClick={() => setPhotoIndex(i)}
                  aria-label={`Photo ${i + 1}`}
                >
                  <img src={optimized(url, 200)} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="detail-info">
          <div className="detail-tags">
            {available ? (
              <span className={isRent ? "tag-rent" : "tag-buy"}>{isRent ? "RENT" : "BUY"}</span>
            ) : (
              <span className="tag-unavailable">NOT AVAILABLE</span>
            )}
          </div>

          <h2 className="page-title">{listing.title || listing.category}</h2>
          <p className="detail-price">
            {formatPrice(listing.price)}
            {isRent && <span className="detail-price-note"> per rental, up to {MAX_RENTAL_DAYS} days</span>}
          </p>
          <p className="detail-posted">
            Posted {timeAgo(listing.created_at)} · {formatDate(listing.created_at)}
          </p>

          <div className="detail-tiles">
            <div className="detail-tile"><span>Size</span><strong>{listing.size}</strong></div>
            <div className="detail-tile"><span>Condition</span><strong>{listing.condition}</strong></div>
            <div className="detail-tile"><span>Category</span><strong>{listing.category}</strong></div>
          </div>

          {listing.description && <p className="detail-description">{listing.description}</p>}

          <Link to={isMine ? "/profile" : `/users/${listing.seller_id}`} className="seller-box">
            <span className="avatar-circle">{initials(listing.seller_username)}</span>
            <div>
              <p className="seller-name">@{listing.seller_username}{isMine ? " (you)" : ""}</p>
              <p className="seller-email">{listing.seller_email}</p>
            </div>
          </Link>

          {renderNotice()}
          {isRent ? renderRentActions() : renderBuyActions()}
          {actionError && !confirming && <p className="error-text">{actionError}</p>}
        </div>
      </div>

      {confirming && (
        <div className="modal-backdrop" onClick={closeConfirm}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h3 className="modal-title">Confirm your {isRent ? "rental" : "purchase"}</h3>
            <p className="modal-item">
              {listing.title || listing.category} · <strong>{formatPrice(listing.price)}</strong> from @{listing.seller_username}
            </p>
            {isRent && rangeReady && (
              <p className="modal-item">
                Dates: <strong>{formatRange(range.start, range.end)}</strong> ({daysBetween(range.start, range.end)} days)
              </p>
            )}

            <div className="disclosure-box">
              <p className="disclosure-title">How checkout works on Pop</p>
              <ul>
                <li>Pop doesn't process payments. You'll pay the seller in person when you meet.</li>
                <li>Pop doesn't offer buyer or seller protection, refunds, or payment guarantees.</li>
                <li>Meet in a safe, public place on campus.</li>
                <li>
                  {isRent
                    ? "Confirming reserves these dates so no one else can book them."
                    : "Confirming marks this item as unavailable for everyone else."}
                </li>
              </ul>
            </div>

            <label className="agree-row">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              I understand how checkout works on Pop.
            </label>

            {actionError && <p className="error-text">{actionError}</p>}

            <div className="detail-buttons">
              <button className="btn-coral" disabled={!agreed || working} onClick={confirmCheckout}>
                {working ? "Confirming..." : isRent ? "Confirm rental" : "Confirm buy"}
              </button>
              <button className="btn-outline" onClick={closeConfirm}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
