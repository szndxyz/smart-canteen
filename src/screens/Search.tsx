import { useMemo, useState, type ReactNode } from "react";
import { MENU } from "../data";
import { money } from "../cart";
import { fuzzyFilter } from "../fuzzy";

type Props = {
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
export default function Search({ onBack, onOpenProduct }: Props) {
  const [query, setQuery] = useState("");

  const results = useMemo(() => fuzzyFilter(query, MENU, (item) => item.name), [query]);

  return (
    <section className="screen search-screen">
      <button type="button" className="bare-icon search-back" onClick={onBack} aria-label="Back">
        <img src="/figma/arrow-left.svg" alt="" />
      </button>

      <div className="glass search-bar">
        <img className="search-bar-icon" src="/figma/search-icon.svg" alt="" />
        <input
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
        {results.length === 0 ? (
          <p className="search-empty">No dishes match “{query.trim()}”.</p>
        ) : (
          results.map(({ item, indices }) => (
            <button
              type="button"
              key={item.id}
              className="search-row"
              onClick={() => onOpenProduct(item.id)}
            >
              <span className="search-row-photo">
                <img src={item.image} alt="" />
              </span>
              <span className="search-row-text">
                <span className="search-row-name">
                  <Highlight text={item.name} indices={indices} />
                </span>
                <span className="search-row-price">${money(item.price)}</span>
              </span>
              <img className="search-row-arrow" src="/figma/arrow-left.svg" alt="" />
            </button>
          ))
        )}
      </div>
    </section>
  );
}
