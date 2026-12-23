import { useMemo, useState } from "react";
import { MENU } from "../data";
import { money } from "../cart";

type Props = {
  onBack: () => void;
  onOpenProduct: (id: string) => void;
};

// Figma "Searching" — frame 2110:28 (arrow-left 14,76 · glass bar 59,70 353x45 · search icon 71,82)
export default function Search({ onBack, onOpenProduct }: Props) {
  const [query, setQuery] = useState("");

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return MENU;
    return MENU.filter((m) => m.name.toLowerCase().includes(needle));
  }, [query]);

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
          spellCheck={false}
          aria-label="Search menu"
        />
      </div>

      <img className="line6" src="/figma/line6.svg" alt="" />

      <div className="search-results">
        {results.length === 0 ? (
          <p className="search-empty">No dishes match “{query.trim()}”.</p>
        ) : (
          results.map((item) => (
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
                <span className="search-row-name">{item.name}</span>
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
