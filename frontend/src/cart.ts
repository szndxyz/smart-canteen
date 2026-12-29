import type { Catalog, CatalogAddon, CatalogProduct } from "./api";

export type CartLine = {
  key: string;
  itemId: string;
  qty: number;
  addons: string[];
};

export type PriceBook = {
  items: Record<string, CatalogProduct>;
  addons: Record<string, CatalogAddon>;
};

export const EMPTY_BOOK: PriceBook = { items: {}, addons: {} };

export function buildPriceBook(catalog: Catalog): PriceBook {
  // Per-product side options and extras behave like add-ons for pricing.
  const productAddons: CatalogAddon[] = (catalog.productOptions ?? []).map((option) => ({
    id: option.id,
    name: option.name,
    price: option.price,
    kind: option.kind === "extra" ? "topping" : "side",
    available: option.available,
    sortOrder: option.sortOrder,
    shopIds: [],
    productId: option.productId,
  }));
  return {
    items: Object.fromEntries((catalog.products ?? []).map((product) => [product.id, product])),
    addons: Object.fromEntries(
      [...catalog.addons, ...productAddons].map((addon) => [addon.id, addon]),
    ),
  };
}

// Figma shows $8.24 for an 8.245 item and $16.49 for portion 2 — keep the raw
// float and format with native toFixed(2), which gives both numbers exactly.
export const money = (n: number) => n.toFixed(2);

export const lineKey = (itemId: string, addons: string[]) =>
  `${itemId}|${[...addons].sort().join(",")}`;

export function addonsPrice(addons: string[], book: PriceBook): number {
  return addons.reduce((sum, id) => sum + (book.addons[id]?.price ?? 0), 0);
}

export function lineTotal(
  line: { itemId: string; qty: number; addons: string[] },
  book: PriceBook,
): number {
  const item = book.items[line.itemId];
  if (!item) return 0;
  return item.price * line.qty + addonsPrice(line.addons, book);
}

export function cartTotal(cart: CartLine[], book: PriceBook): number {
  return cart.reduce((sum, line) => sum + lineTotal(line, book), 0);
}

export function cartCount(cart: CartLine[]): number {
  return cart.reduce((sum, line) => sum + line.qty, 0);
}

/**
 * Reconcile a persisted cart with the live catalog: drop items that were
 * removed or marked sold out, drop unavailable add-ons, merge duplicates.
 */
export function normalizeCart(cart: CartLine[], catalog: Catalog): CartLine[] {
  const items = new Map((catalog.products ?? []).map((item) => [item.id, item]));
  const addons = new Map(catalog.addons.map((addon) => [addon.id, addon]));
  const merged = new Map<string, CartLine>();

  for (const raw of cart) {
    if (!raw || typeof raw.itemId !== "string") continue;
    const item = items.get(raw.itemId);
    if (!item || !item.available) continue;

    const qty = Number.isFinite(raw.qty) ? Math.trunc(raw.qty) : 0;
    if (qty < 1) continue;

    const seen = new Set<string>();
    const validAddons: string[] = [];
    for (const id of Array.isArray(raw.addons) ? raw.addons : []) {
      if (typeof id !== "string" || seen.has(id)) continue;
      const addon = addons.get(id);
      if (!addon || !addon.available) continue;
      if (addon.productId) {
        if (addon.productId !== item.id) continue;
      } else if (addon.shopIds && !addon.shopIds.includes(item.shopId)) {
        continue;
      }
      seen.add(id);
      validAddons.push(id);
    }

    const key = lineKey(raw.itemId, validAddons);
    const existing = merged.get(key);
    if (existing) {
      existing.qty = Math.min(99, existing.qty + qty);
    } else {
      merged.set(key, {
        key,
        itemId: raw.itemId,
        qty: Math.min(99, qty),
        addons: validAddons,
      });
    }
  }

  return [...merged.values()];
}
