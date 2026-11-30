import { Link } from "react-router-dom";

// Shown for any address that isn't a page in Pop
export default function NotFound() {
  return (
    <div className="empty-state">
      <h2 className="page-title">Page not found</h2>
      <p className="page-subtitle">We couldn't find that page. It may have been moved or the link may be wrong.</p>
      <Link to="/" className="btn-coral">Back to the feed</Link>
    </div>
  );
}
