// Fuzzy matcher for the menu search: every whitespace-separated token of the query
// must match as a substring or an ordered subsequence of the text (case-insensitive).
// Substrings beat scattered matches; matches at the start / at word boundaries and
// runs of consecutive characters score higher, so e.g. "fr" ranks "Crispy French Fries"
// above anything that only has f…r far apart.

export type FuzzyMatch = {
  score: number;
  /** Character indices in the original text that matched, ascending. */
  indices: number[];
};

type TokenHit = { score: number; indices: number[] };

const WORD_CHAR = /[a-z0-9]/;

function isBoundary(hay: string, i: number): boolean {
  return i === 0 || !WORD_CHAR.test(hay[i - 1]);
}

function scoreToken(token: string, hay: string): TokenHit | null {
  // 1) Direct substring — strongest signal.
  const at = hay.indexOf(token);
  if (at !== -1) {
    let score = 1000 + token.length * 8;
    if (at === 0) score += 300;
    else if (isBoundary(hay, at)) score += 150;
    score -= at * 2;
    const indices: number[] = [];
    for (let i = 0; i < token.length; i++) indices.push(at + i);
    return { score, indices };
  }

  // 2) Ordered subsequence with gap / boundary scoring.
  let score = 0;
  let prev = -2;
  let first = -1;
  const indices: number[] = [];
  let ti = 0;
  for (let i = 0; i < hay.length && ti < token.length; i++) {
    if (hay[i] !== token[ti]) continue;
    if (first === -1) first = i;
    indices.push(i);
    score += 10;
    if (i === prev + 1) score += 18;
    else if (prev >= 0) score -= Math.min(40, (i - prev - 1) * 3);
    if (isBoundary(hay, i)) score += 14;
    prev = i;
    ti++;
  }
  if (ti < token.length) return null;
  score -= first * 4;
  return { score, indices };
}

export function fuzzyMatch(query: string, text: string): FuzzyMatch | null {
  const q = query.trim().toLowerCase();
  if (!q) return { score: 0, indices: [] };
  const hay = text.toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);
  const indices = new Set<number>();
  let score = 0;
  for (const token of tokens) {
    const hit = scoreToken(token, hay);
    if (!hit) return null;
    score += hit.score;
    for (const i of hit.indices) indices.add(i);
  }
  return { score, indices: [...indices].sort((a, b) => a - b) };
}

/** Fuzzy-filter and rank `items` by the `key(item)` text. Stable for equal scores. */
export function fuzzyFilter<T>(
  query: string,
  items: T[],
  key: (item: T) => string,
): { item: T; indices: number[] }[] {
  const q = query.trim();
  if (!q) return items.map((item) => ({ item, indices: [] }));
  const scored: { item: T; score: number; indices: number[]; order: number }[] = [];
  items.forEach((item, order) => {
    const m = fuzzyMatch(q, key(item));
    if (m) scored.push({ item, score: m.score, indices: m.indices, order });
  });
  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.map(({ item, indices }) => ({ item, indices }));
}
