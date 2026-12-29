import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CatalogProduct } from "../api";
import { money } from "../cart";
import { fuzzyFilter } from "../fuzzy";
import "./Search.css";

type Props = {
  products: CatalogProduct[];
  loading?: boolean;
  onBack: () => void;
  onOpenProduct: (id: string) => void;
};

// Renders the item name with the fuzzy-matched characters highlighted.
function Highlight({ text, indices }: { text: string; indices: number[] }) {
  if (indices.length === 0) return <>{text}</>;
  const hit = new Set(indices);
  const out: ReactNode[] = [];
  let run = "";
  let runHit = hit.has(0);
  for (let i = 0; i < text.length; i++) {
    const isHit = hit.has(i);
    if (isHit !== runHit) {
      out.push(
        runHit ? (
          <mark key={i} className="search-hit">
            {run}
          </mark>
        ) : (
          <span key={i}>{run}</span>
        ),
      );
      run = "";
      runHit = isHit;
    }
    run += text[i];
  }
  if (run) {
    out.push(
      runHit ? (
        <mark key="end" className="search-hit">
          {run}
        </mark>
      ) : (
        <span key="end">{run}</span>
      ),
    );
  }
  return <>{out}</>;
}

// Figma "Searching" — frame 2110:28 (arrow-left 14,76 · glass bar 59,70 353x45 · search icon 71,82)
export default function Search({ products, loading = false, onBack, onOpenProduct }: Props) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // Pop the keyboard / focus the field the moment the screen-in animation (0.26s)
  // finishes; the timer is the fallback when animations are disabled.
  const focusInput = useCallback(() => {
    const el = inputRef.current;
    if (el && document.activeElement !== el) el.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const t = window.setTimeout(focusInput, 280);
    return () => window.clearTimeout(t);
  }, [focusInput]);

  const results = useMemo(
    () => fuzzyFilter(query, products, (product) => product.name),
    [query, products],
  );

  return (
    <section
      className="screen search-screen"
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) focusInput();
      }}
    >
      <button type="button" className="bare-icon search-back" onClick={onBack} aria-label="Back">
        <img src="/figma/arrow-left.svg" alt="" />
      </button>

      <div className="glass search-bar">
        <img className="search-bar-icon" src="/figma/search-icon.svg" alt="" />
        <input
          ref={inputRef}
          className="search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search"
          autoComplete="off"
          autoCapitalize="off"
          enterKeyHint="search"
          spellCheck={false}
          aria-label="Search menu"
        />
      </div>

      <img className="line6" src="/figma/line6.svg" alt="" />

      <div className="search-results">
        {loading ? (
          <div className="search-skeleton" role="status" aria-live="polite">
            {[0, 1, 2, 3].map((index) => (
              <div className="search-row search-row-skeleton" key={index} aria-hidden="true">
                <span className="skeleton sk-search-photo" />
                <span className="search-row-text">
                  <span className="skeleton sk-search-name" />
                  <span className="skeleton sk-search-price" />
                </span>
              </div>
            ))}
            <span className="sr-only">Loading today’s menu…</span>
          </div>
        ) : results.length === 0 ? (
          <p className="search-empty">No results.</p>
        ) : (
          results.map(({ item, indices }) => (
            <button
              type="button"
              key={item.id}
              className={"search-row" + (item.available ? "" : " is-unavailable")}
              onClick={() => item.available && onOpenProduct(item.id)}
              disabled={!item.available}
            >
              <span className="search-row-photo">
                <img src={item.image} alt="" />
              </span>
              <span className="search-row-text">
                <span className="search-row-name">
                  <Highlight text={item.name} indices={indices} />
                </span>
                {item.available ? (
                  <span className="search-row-price">${money(item.price)}</span>
                ) : (
                  <span className="search-row-price">Sold out</span>
                )}
              </span>
              {item.available && (
                <img className="search-row-arrow" src="/figma/arrow-left.svg" alt="" />
              )}
            </button>
          ))
        )}
      </div>
    </section>
  );
}
