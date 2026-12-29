import { useState } from "react";
import type { SalesRange, SalesSeries } from "../api";
import { money } from "../cart";
import JellyRadio from "./JellyRadio";
import "./SalesGraph.css";

const RANGES: Array<{ value: SalesRange; label: string }> = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
  { value: "total", label: "Total" },
];

export default function SalesGraph({ series }: { series: SalesSeries }) {
  const [range, setRange] = useState<SalesRange>("day");
  const [active, setActive] = useState<number | null>(null);
  const buckets = series?.[range] ?? [];
  const revenue = buckets.reduce((sum, bucket) => sum + bucket.revenue, 0);
  const orders = buckets.reduce((sum, bucket) => sum + bucket.orders, 0);
  const max = buckets.reduce((top, bucket) => Math.max(top, bucket.revenue), 0);
  const step = Math.max(1, Math.ceil(buckets.length / 8));
  const hint =
    range === "day"
      ? "Today by hour (UTC)"
      : range === "week"
        ? "This week, Sunday to Saturday (UTC)"
        : range === "month"
          ? `This month, day 1 to ${buckets.length || 31} (UTC)`
          : range === "year"
            ? "This year by month (UTC)"
            : "All time by year";
  // Day hours read better as "00:00", "03:00" instead of "00", "03".
  const labelOf = (label: string) => (range === "day" ? `${label}:00` : label);
  const activeBucket = active !== null ? buckets[active] : undefined;

  const pickRange = (next: SalesRange) => {
    setRange(next);
    setActive(null);
  };

  return (
    <div className="sales-graph">
      <div className="sales-graph-top">
        <JellyRadio
          items={RANGES}
          value={range}
          onChange={(next) => pickRange(next as SalesRange)}
          ariaLabel="Sales range"
          size="sm"
          gap={6}
          radius={14}
          chipColor="var(--bg)"
          textColor="var(--ink)"
          activeColor="#1f9a40"
          activeTextColor="#ffffff"
          swell={0.16}
          barge={4}
        />
      </div>

      <p className="sales-graph-hint">{hint}</p>

      <div className="sales-graph-summary">
        <div>
          <span>Revenue</span>
          <strong>${money(revenue)}</strong>
        </div>
        <div>
          <span>Orders</span>
          <strong>{orders}</strong>
        </div>
      </div>

      <p className={"sales-graph-detail" + (activeBucket ? "" : " is-empty")} aria-live="polite">
        {activeBucket
          ? `${labelOf(activeBucket.label)} · $${money(activeBucket.revenue)} · ${activeBucket.orders} ${activeBucket.orders === 1 ? "order" : "orders"}`
          : "Hover or tap a bar to see its value."}
      </p>

      <div className="sales-bars" role="list" aria-label={`Sales graph for ${range}`}>
        {buckets.map((bucket, index) => {
          const height = max > 0 ? (bucket.revenue / max) * 100 : 0;
          const showLabel = buckets.length <= 12 || index % step === 0 || index === buckets.length - 1;
          const name = labelOf(bucket.label);
          const activeClass = active === index ? " is-active" : "";
          return (
            <div
              className={"sales-bar" + activeClass}
              role="listitem"
              tabIndex={0}
              key={`${bucket.label}-${index}`}
              aria-label={`${name}: $${money(bucket.revenue)}, ${bucket.orders} ${bucket.orders === 1 ? "order" : "orders"}`}
              title={`${name}: $${money(bucket.revenue)} · ${bucket.orders} ${bucket.orders === 1 ? "order" : "orders"}`}
              onMouseEnter={() => setActive(index)}
              onMouseLeave={() => setActive((current) => (current === index ? null : current))}
              onFocus={() => setActive(index)}
              onBlur={() => setActive((current) => (current === index ? null : current))}
              onClick={() => setActive(index)}
            >
              <div className="sales-bar-track">
                <span
                  className={"sales-bar-fill" + (height > 0 ? "" : " is-zero")}
                  style={{ height: `${height}%` }}
                />
              </div>
              <span className="sales-bar-label">{showLabel ? name : ""}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
