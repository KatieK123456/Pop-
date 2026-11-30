// Small helpers shared by the profile and listing pages

export function initials(name) {
  if (!name) return "";
  return name.slice(0, 2).toUpperCase();
}

// For timestamps like created_at ("2026-11-20T18:16:16.190Z")
export function formatDate(value) {
  return new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function formatPrice(value) {
  const n = Number(value);
  return Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`;
}

// "Posted 3 days ago", so buyers can tell how old a listing is
export function timeAgo(value) {
  const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
  const units = [
    ["year", 365 * 24 * 3600],
    ["month", 30 * 24 * 3600],
    ["week", 7 * 24 * 3600],
    ["day", 24 * 3600],
    ["hour", 3600],
    ["minute", 60],
  ];
  for (const [name, size] of units) {
    const n = Math.floor(seconds / size);
    if (n >= 1) return `${n} ${name}${n === 1 ? "" : "s"} ago`;
  }
  return "just now";
}

// ---- Calendar days ----
// Rental dates are plain "2026-12-03" strings. These helpers work with them in local time,
// so a date never shifts by a day because of time zones.

export function parseDay(day) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function toDay(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(day, n) {
  const date = parseDay(day);
  date.setDate(date.getDate() + n);
  return toDay(date);
}

// Number of days from a to b, counting both ends (Dec 3 to Dec 5 = 3 days)
export function daysBetween(a, b) {
  return Math.round((parseDay(b) - parseDay(a)) / 86400000) + 1;
}

export function formatDay(day, withYear = false) {
  return parseDay(day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

export function formatRange(start, end) {
  return start === end ? formatDay(start) : `${formatDay(start)} – ${formatDay(end)}`;
}

// Where a rental is right now, compared to today
export function rentalPhase(rental, today) {
  if (rental.start_date > today) return "upcoming";
  if (rental.end_date >= today) return "active";
  return "overdue";
}
