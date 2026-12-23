import { ADDONS_BY_ID, getMenuItem } from "./data";

export type CartLine = {
  key: string;
  itemId: string;
  qty: number;
  addons: string[];
};

// Figma shows $8.24 for a 8.245 item and $16.49 for portion 2 — keep the raw
// float and format with native toFixed(2), which gives both numbers exactly.
export const money = (n: number) => n.toFixed(2);

export const lineKey = (itemId: string, addons: string[]) =>
  `${itemId}|${[...addons].sort().join(",")}`;

export function addonsPrice(addons: string[]): number {
  return addons.reduce((sum, id) => sum + (ADDONS_BY_ID[id]?.price ?? 0), 0);
}

export function lineTotal(line: { itemId: string; qty: number; addons: string[] }): number {
  const item = getMenuItem(line.itemId);
  return item.price * line.qty + addonsPrice(line.addons);
}

export function cartTotal(cart: CartLine[]): number {
  return cart.reduce((sum, line) => sum + lineTotal(line), 0);
}

export function cartCount(cart: CartLine[]): number {
  return cart.reduce((sum, line) => sum + line.qty, 0);
}
