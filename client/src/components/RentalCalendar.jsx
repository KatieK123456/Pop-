import { useState } from "react";
import { addDays, daysBetween, formatDay, parseDay, toDay } from "../format.js";

export const MAX_RENTAL_DAYS = 14;
export const MAX_DAYS_AHEAD = 90;

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

// True if the day falls inside any booked range
function isBooked(day, booked) {
  return booked.some((b) => day >= b.start_date && day <= b.end_date);
}

// The first day from today on that isn't booked
export function nextAvailable(booked, today) {
  let day = today;
  for (let i = 0; i <= MAX_DAYS_AHEAD; i++) {
    if (!isBooked(day, booked)) return day;
    day = addDays(day, 1);
  }
  return null;
}

// A month calendar that shows booked dates and lets a renter pick a start and end date.
// booked: [{ start_date, end_date }]. range: { start, end } or null. onChange(range) when picking.
// readOnly: just shows the bookings (for the owner, or when the item can't be rented).
export default function RentalCalendar({ booked, today, range, onChange, readOnly = false }) {
  // Open on the month of the picked dates, or else the next day that's free
  const [month, setMonth] = useState(() => {
    const first = parseDay(range?.start || nextAvailable(booked, today) || today);
    return new Date(first.getFullYear(), first.getMonth(), 1);
  });
  const [hint, setHint] = useState("");

  const lastDay = addDays(today, MAX_DAYS_AHEAD);
  const firstOfThisMonth = new Date(parseDay(today).getFullYear(), parseDay(today).getMonth(), 1);
  const canGoBack = month > firstOfThisMonth;
  const canGoForward = toDay(new Date(month.getFullYear(), month.getMonth() + 1, 1)) <= lastDay;

  // Build the grid: blank cells before the 1st, then each day of the month
  const cells = [];
  for (let i = 0; i < month.getDay(); i++) cells.push(null);
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  for (let d = 1; d <= daysInMonth; d++) cells.push(toDay(new Date(month.getFullYear(), month.getMonth(), d)));

  function pick(day) {
    if (readOnly) return;
    setHint("");

    // First click (or starting over): choose the start date
    if (!range || range.end || day < range.start) {
      onChange({ start: day, end: null });
      return;
    }
    // Second click: choose the end date, as long as no booked day is in between
    for (let d = range.start; d <= day; d = addDays(d, 1)) {
      if (isBooked(d, booked)) {
        setHint("Your dates can't include days someone else already reserved.");
        onChange({ start: day, end: null });
        return;
      }
    }
    if (daysBetween(range.start, day) > MAX_RENTAL_DAYS) {
      setHint(`Rentals can be up to ${MAX_RENTAL_DAYS} days long.`);
      return;
    }
    onChange({ start: range.start, end: day });
  }

  function classesFor(day) {
    const past = day < today;
    const tooFar = day > lastDay;
    const taken = isBooked(day, booked);
    const classes = ["cal-day"];
    if (day === today) classes.push("today");
    if (past || tooFar) classes.push("disabled");
    else if (taken) classes.push("booked");
    if (range && range.start) {
      const end = range.end || range.start;
      if (day >= range.start && day <= end) classes.push("selected");
      if (day === range.start) classes.push("range-start");
      if (day === end) classes.push("range-end");
    }
    return { className: classes.join(" "), disabled: readOnly || past || tooFar || taken };
  }

  const monthName = month.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  return (
    <div className="calendar">
      <div className="cal-header">
        <button
          type="button"
          className="cal-nav"
          disabled={!canGoBack}
          onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          aria-label="Previous month"
        >‹</button>
        <span className="cal-month">{monthName}</span>
        <button
          type="button"
          className="cal-nav"
          disabled={!canGoForward}
          onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          aria-label="Next month"
        >›</button>
      </div>

      <div className="cal-grid">
        {WEEKDAYS.map((w, i) => <span key={i} className="cal-weekday">{w}</span>)}
        {cells.map((day, i) => {
          if (!day) return <span key={`blank-${i}`} />;
          const { className, disabled } = classesFor(day);
          return (
            <button
              key={day}
              type="button"
              className={className}
              disabled={disabled}
              onClick={() => pick(day)}
              aria-label={formatDay(day, true)}
            >
              {parseDay(day).getDate()}
            </button>
          );
        })}
      </div>

      <div className="cal-legend">
        <span><i className="legend-dot booked" /> Reserved</span>
        {!readOnly && <span><i className="legend-dot selected" /> Your dates</span>}
      </div>
      {hint && <p className="error-text cal-hint">{hint}</p>}
    </div>
  );
}
