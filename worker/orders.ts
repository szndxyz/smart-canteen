// Order workflow rules + read helpers shared by customer and staff endpoints
// (mirrors backend/src/orders.php).

import { isoTime, round3 } from "./http";

export const ORDER_STATUSES = ["pending", "preparing", "ready", "completed", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const NEXT_STATUSES: Record<OrderStatus, OrderStatus[]> = {
  pending: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === "string" && (ORDER_STATUSES as readonly string[]).includes(value);
}

export type OrderRow = {
  id: number;
  order_code: string;
  status: string;
  total_amount: number;
  created_at: string;
  updated_at: string;
  customer_name: string;
  customer_username: string;
};

type OrderLineRow = {
  order_id: number;
  item_id: string;
  item_name: string;
  unit_price: number;
  qty: number;
  addons_json: string;
  addons_price: number;
  line_total: number;
};

export type OrderLine = {
  itemId: string;
  name: string;
  unitPrice: number;
  qty: number;
  addons: Array<{ id: string; name: string; price: number }>;
  addonsPrice: number;
  lineTotal: number;
};

export type Order = {
  id: number;
  code: string;
  status: string;
  total: number;
  createdAt: string;
  updatedAt: string;
  customerName: string;
  customerUsername: string;
  items: OrderLine[];
};

export const ORDER_SELECT_SQL =
  "SELECT o.id AS id, o.order_code AS order_code, o.status AS status, o.total_amount AS total_amount, " +
  "o.created_at AS created_at, o.updated_at AS updated_at, " +
  "c.username AS customer_name, c.username AS customer_username " +
  "FROM orders o JOIN customers c ON c.id = o.customer_id";

export async function hydrateOrders(db: D1Database, rows: OrderRow[]): Promise<Order[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => Number(row.id));
  const placeholders = ids.map(() => "?").join(", ");
  const result = await db
    .prepare(
      "SELECT order_id, item_id, item_name, unit_price, qty, addons_json, addons_price, line_total " +
        `FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id ASC`,
    )
    .bind(...ids)
    .all<OrderLineRow>();

  const linesByOrder = new Map<number, OrderLine[]>();
  for (const line of result.results ?? []) {
    let addons: OrderLine["addons"] = [];
    try {
      const parsed = JSON.parse(String(line.addons_json ?? "[]"));
      if (Array.isArray(parsed)) addons = parsed;
    } catch {
      addons = [];
    }
    const orderId = Number(line.order_id);
    const list = linesByOrder.get(orderId) ?? [];
    list.push({
      itemId: String(line.item_id),
      name: String(line.item_name),
      unitPrice: round3(Number(line.unit_price)),
      qty: Number(line.qty),
      addons,
      addonsPrice: round3(Number(line.addons_price)),
      lineTotal: round3(Number(line.line_total)),
    });
    linesByOrder.set(orderId, list);
  }

  return rows.map((row) => {
    const id = Number(row.id);
    return {
      id,
      code: String(row.order_code),
      status: String(row.status),
      total: round3(Number(row.total_amount)),
      createdAt: isoTime(row.created_at),
      updatedAt: isoTime(row.updated_at),
      customerName: String(row.customer_name ?? ""),
      customerUsername: String(row.customer_username ?? ""),
      items: linesByOrder.get(id) ?? [],
    };
  });
}

export async function fetchOrder(db: D1Database, orderId: number): Promise<Order | null> {
  const row = await db
    .prepare(`${ORDER_SELECT_SQL} WHERE o.id = ? LIMIT 1`)
    .bind(orderId)
    .first<OrderRow>();
  if (!row) return null;
  const orders = await hydrateOrders(db, [row]);
  return orders[0] ?? null;
}
