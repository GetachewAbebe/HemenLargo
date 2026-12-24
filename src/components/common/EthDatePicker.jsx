import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import {
  ETHIOPIAN_MONTHS_AM,
  ETHIOPIAN_WEEKDAYS_AM,
  formatEthiopianDate,
  getDaysInEthiopianMonth,
  toEthiopianDate,
  toGregorianDate,
} from "../../utils/ethiopianDate";
import { localDateKey } from "../../services/formatters";

// Values are local "YYYY-MM-DD" keys, the same as the rest of the app stores; only the
// display and the calendar grid are Ethiopian.
const keyToDate = (key) => {
  const [y, m, d] = String(key || "").split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : new Date();
};

const WEEKDAY_INITIALS = ETHIOPIAN_WEEKDAYS_AM.map((name) => name.charAt(0));
const POPOVER_WIDTH = 296;
const POPOVER_HEIGHT = 340;

/**
 * Ethiopian-calendar date picker.
 *   value / max: "YYYY-MM-DD" (Gregorian, local) · onChange(key)
 *   variant: "field" (looks like a form input) or "card" (large tile on the sales page)
 */
export default function EthDatePicker({ value, onChange, max, variant = "field", id, label = "Date", className = "" }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => {
    const eth = toEthiopianDate(keyToDate(value));
    return { year: eth.year, month: eth.month };
  });
  const [position, setPosition] = useState(null);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const titleId = useId();

  const todayKey = localDateKey();
  const selected = toEthiopianDate(keyToDate(value));
  const isToday = value === todayKey;

  const openPicker = () => {
    setView({ year: selected.year, month: selected.month });
    setOpen(true);
  };

  // Fixed positioning so the calendar is never clipped by a scrolling dialog.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const below = window.innerHeight - rect.bottom >= POPOVER_HEIGHT + 8;
      // Line up with the trigger's left edge, keeping the calendar on screen.
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - POPOVER_WIDTH - 8));
      setPosition({ left, top: below ? rect.bottom + 6 : Math.max(8, rect.top - POPOVER_HEIGHT - 6) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => {
      if (popoverRef.current?.contains(e.target) || triggerRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const shiftMonth = (delta) =>
    setView(({ year, month }) => {
      let m = month + delta;
      let y = year;
      if (m < 1) {
        m = 13;
        y -= 1;
      } else if (m > 13) {
        m = 1;
        y += 1;
      }
      return { year: y, month: m };
    });

  const firstWeekday = toGregorianDate(view.year, view.month, 1).getDay();
  const daysInMonth = getDaysInEthiopianMonth(view.year, view.month);
  const cells = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const nextMonthStart = localDateKey(
    toGregorianDate(view.month === 13 ? view.year + 1 : view.year, view.month === 13 ? 1 : view.month + 1, 1)
  );
  const canGoNext = !max || nextMonthStart <= max;

  const pick = (day) => {
    const key = localDateKey(toGregorianDate(view.year, view.month, day));
    if (max && key > max) return;
    onChange(key);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={`eth-date eth-date--${variant}${isToday ? " is-today" : " is-other"} ${className}`.trim()}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${formatEthiopianDate(keyToDate(value), "full")}`}
        onClick={() => (open ? setOpen(false) : openPicker())}
      >
        <span className="eth-date-icon" aria-hidden="true">
          <CalendarDays size={variant === "card" ? 18 : 16} />
        </span>
        <span className="eth-date-text">
          {variant === "card" && <small>{isToday ? "Today" : selected.weekdayAm}</small>}
          <strong>
            {selected.monthNameAm} {selected.day}, {selected.year}
          </strong>
        </span>
      </button>

      {open &&
        position &&
        createPortal(
          <div
            ref={popoverRef}
            className="eth-pop"
            role="dialog"
            aria-labelledby={titleId}
            style={{ left: position.left, top: position.top, width: POPOVER_WIDTH }}
          >
            <div className="eth-pop-head">
              <button type="button" className="eth-pop-nav" onClick={() => shiftMonth(-1)} aria-label="Previous month">
                <ChevronLeft size={17} />
              </button>
              <strong id={titleId}>
                {ETHIOPIAN_MONTHS_AM[view.month - 1]} {view.year}
              </strong>
              <button
                type="button"
                className="eth-pop-nav"
                onClick={() => shiftMonth(1)}
                disabled={!canGoNext}
                aria-label="Next month"
              >
                <ChevronRight size={17} />
              </button>
            </div>
            <div className="eth-pop-grid" role="grid">
              {WEEKDAY_INITIALS.map((initial, i) => (
                <span key={`w${i}`} className="eth-pop-weekday" role="columnheader" title={ETHIOPIAN_WEEKDAYS_AM[i]}>
                  {initial}
                </span>
              ))}
              {cells.map((day, i) => {
                if (!day) return <span key={`e${i}`} />;
                const key = localDateKey(toGregorianDate(view.year, view.month, day));
                const disabled = Boolean(max && key > max);
                return (
                  <button
                    key={key}
                    type="button"
                    role="gridcell"
                    className={`eth-pop-day${key === value ? " is-selected" : ""}${key === todayKey ? " is-today" : ""}`}
                    disabled={disabled}
                    aria-selected={key === value}
                    onClick={() => pick(day)}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
            <div className="eth-pop-foot">
              <span>{formatEthiopianDate(keyToDate(value), "full")}</span>
              {!isToday && (
                <button type="button" className="eth-pop-today" onClick={() => {
                    onChange(todayKey);
                    setOpen(false);
                  }}>
                  Today
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
