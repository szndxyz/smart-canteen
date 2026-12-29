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

const RANGE_HINT: Record<SalesRange, string> = {
  day: "Today by hour (UTC)",
  week: "Last 7 days",
  month: "Last 30 days",
  year: "This year by month",
  total: "All time by year",
};

export default function SalesGraph({ series }: { series: SalesSeries }) {
  const [range, setRange] = useState<SalesRange>("day");
  const buckets = series?.[range] ?? [];
  const revenue = buckets.reduce((sum, bucket) => sum + bucket.revenue, 0);
  const orders = buckets.reduce((sum, bucket) => sum + bucket.orders, 0);
  const max = buckets.reduce((top, bucket) => Math.max(top, bucket.revenue), 0);
  const step = Math.max(1, Math.ceil(buckets.length / 8));

  return (
    <div className="sales-graph">
      <div className="sales-graph-top">
        <JellyRadio
          items={RANGES}
          value={range}
          onChange={(next) => setRange(next as SalesRange)}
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

      <p className="sales-graph-hint">{RANGE_HINT[range]}</p>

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

      <div className="sales-bars" role="list" aria-label={`Sales graph for ${range}`}>
        {buckets.map((bucket, index) => {
          const height = max > 0 ? (bucket.revenue / max) * 100 : 0;
          const showLabel = buckets.length <= 12 || index % step === 0 || index === buckets.length - 1;
          return (
            <div
              className="sales-bar"
              role="listitem"
              key={`${bucket.label}-${index}`}
              aria-label={`${bucket.label}: $${money(bucket.revenue)}, ${bucket.orders} ${bucket.orders === 1 ? "order" : "orders"}`}
              title={`${bucket.label}: $${money(bucket.revenue)} · ${bucket.orders} ${bucket.orders === 1 ? "order" : "orders"}`}
            >
              <div className="sales-bar-track">
                <span
                  className={"sales-bar-fill" + (height > 0 ? "" : " is-zero")}
                  style={{ height: `${height}%` }}
                />
              </div>
              <span className="sales-bar-label">{showLabel ? bucket.label : ""}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
