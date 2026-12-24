import React from "react";

const liters = (value) => value.toLocaleString("en-US", { maximumFractionDigits: 1 });

/** Liters of one product sold per day. Grows to fill the card it sits in. */
export default function DailyLiters({ name, days }) {
  const max = Math.max(0, ...days.map((d) => d.liters));
  const bestDay = days.findLastIndex((d) => d.liters === max);

  return (
    <div className="inv-days">
      <h4>Liters sold per day, last {days.length} days</h4>
      <div className="inv-days-plot" aria-hidden="true">
        {days.map((d, i) => (
          <div key={d.key} className="inv-day">
            <div className="inv-day-track">
              {d.liters > 0 && (
                <span className="inv-day-bar" style={{ height: `${(d.liters / max) * 100}%` }}>
                  {i === bestDay && <b>{liters(d.liters)} L</b>}
                </span>
              )}
            </div>
            <small>{d.label}</small>
            <span className={`inv-day-tip${i < 2 ? " is-first" : i > days.length - 3 ? " is-last" : ""}`}>
              {d.detail}: <strong>{liters(d.liters)} L</strong>
            </span>
          </div>
        ))}
        {max === 0 && <p className="inv-days-empty">No sales in the last {days.length} days</p>}
      </div>
      <table className="sr-only">
        <caption>Liters of {name} sold per day</caption>
        <tbody>
          {days.map((d) => (
            <tr key={d.key}>
              <th scope="row">{d.detail}</th>
              <td>{liters(d.liters)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
