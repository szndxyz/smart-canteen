



export type Role = "customer" | "employee" | "admin";

export type User = {
  id: number;
  role: Role;
  username: string;
  /** Customers: their username. Staff: their full name. */
  name: string;
  /** Customers: /api/avatar.php?... (picture fetched from the school server). Staff: null. */
  avatar: string | null;
};

export type CatalogItem = {
  id: string;
  name: string;
  price: number;
  image: string;
  available: boolean;
  sortOrder?: number;
  category?: string;
  ownerId?: number | null;
};


export type CatalogProduct = {
  id: string;
  shopId: string;
  name: string;
  price: number;
  image: string;
  available: boolean;
  sortOrder?: number;
};

export type ProductOption = {
  id: string;
  productId: string;
  name: string;
  price: number;
  kind: "side" | "extra";
  available: boolean;
  sortOrder?: number;
};

export type CatalogAddon = {
  id: string;
  name: string;
  price: number;
  kind: "topping" | "side";
  available: boolean;
  sortOrder?: number;
  /** Shops this add-on belongs to. */
  shopIds?: string[];
  /** Set when this add-on is a product-specific side option or extra. */
  productId?: string;
};

export type Catalog = {
  /** Shops shown as tiles on the start page. */
  items: CatalogItem[];
  addons: CatalogAddon[];
  /** Products per shop. Optional so older API builds still load. */
  products?: CatalogProduct[];
  /** Per-product side options and extras (uploaded with the product). */
  productOptions?: ProductOption[];
};

export type OrderStatus = "pending" | "preparing" | "ready" | "completed" | "cancelled";

export type OrderAddon = { id: string; name: string; price: number };

export type OrderLine = {
  itemId: string;
  name: string;
  unitPrice: number;
  qty: number;
  addons: OrderAddon[];
  addonsPrice: number;
  lineTotal: number;
};

export type Order = {
  id: number;
  code: string;
  status: OrderStatus;
  total: number;
  createdAt: string;
  updatedAt: string;
  customerName: string;
  customerUsername: string;
  items: OrderLine[];
};

export type OrderDraftLine = {
  itemId: string;
  qty: number;
  addons: string[];
};

export type RequestStatus = "pending" | "approved" | "rejected";

export type EmployeeRequest = {
  id: number;
  username: string;
  name: string;
  status: RequestStatus;
  createdAt: string;
  reviewedAt: string | null;
};

export type ShopRequest = {
  id: number;
  employeeId: number;
  employeeName?: string;
  name: string;
  category: string;
  image: string;
  status: RequestStatus;
  shopId: string | null;
  createdAt: string;
  reviewedAt: string | null;
};

export type SalesRange = "day" | "week" | "month" | "year" | "total";

export type SalesBucket = {
  label: string;
  revenue: number;
  orders: number;
};

export type SalesSeries = Record<SalesRange, SalesBucket[]>;

export type AdminShop = {
  id: string;
  name: string;
  price: number;
  image: string;
  available: boolean;
  category?: string;
  ownerId?: number | null;
};

export type AdminOverview = {
  stats: {
    totalOrders: number;
    activeOrders: number;
    pendingOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    revenueToday: number;
    ordersToday: number;
  };
  series: SalesSeries;
  employeeRequests: EmployeeRequest[];
  shopRequests: ShopRequest[];
  users: {
    customers: Array<{
      id: number;
      username: string;
      orderCount: number;
      createdAt: string;
    }>;
    employees: Array<{ id: number; username: string; name: string; createdAt: string }>;
    admins: Array<{ id: number; username: string; name: string; createdAt: string }>;
    counts: { customers: number; employees: number; admins: number };
  };
  menu: AdminShop[];
};


export type EmployeeShopProduct = {
  id: string;
  name: string;
  price: number;
  image: string;
  available: boolean;
  sortOrder?: number;
  options: ProductOption[];
};

export type EmployeeShop = {
  id: string;
  name: string;
  category: string;
  image: string;
  available: boolean;
  products: EmployeeShopProduct[];
};

export type EmployeeWorkspace = {
  requests: ShopRequest[];
  shops: EmployeeShop[];
};

export type OptionInput = { name: string; price: number };

export const ORDER_STATUSES: OrderStatus[] = [
  "pending",
  "preparing",
  "ready",
  "completed",
  "cancelled",
];

export const NEXT_STATUSES: Record<OrderStatus, OrderStatus[]> = {
  pending: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Pending",
  preparing: "Preparing",
  ready: "Ready",
  completed: "Completed",
  cancelled: "Cancelled",
};

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

let csrfToken = "";
let csrfPromise: Promise<void> | null = null;
let mePromise: Promise<{ user: User | null }> | null = null;
const inflightGets = new Map<string, Promise<unknown>>();

const GET_TIMEOUT_MS = 15000;
const POST_TIMEOUT_MS = 30000;

function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function offlineError(): ApiError {
  return new ApiError("You are offline. Check your connection and try again.", 0);
}

function networkError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof DOMException && error.name === "AbortError") {
    return new ApiError("The connection is too slow. Check your signal and try again.", 0);
  }
  if (isOffline()) return offlineError();
  return new ApiError("Cannot reach the canteen server. Check your connection and try again.", 0);
}

function fetchWithTimeout(input: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
}

function captureToken(response: Response) {
  const token = response.headers.get("X-CSRF-Token");
  if (token) csrfToken = token;
}

async function fetchMeOnce(): Promise<{ user: User | null }> {
  if (isOffline()) throw offlineError();
  let response: Response;
  try {
    response = await fetchWithTimeout(
      "/api/auth/me.php",
      { method: "GET", credentials: "same-origin", cache: "no-store" },
      GET_TIMEOUT_MS,
    );
  } catch (error) {
    throw networkError(error);
  }
  captureToken(response);
  const data = await readJson(response);
  if (!response.ok) {
    throw new ApiError(pickError(data, "Could not reach the canteen server."), response.status);
  }
  return data as { user: User | null };
}

function fetchMeRaw(): Promise<{ user: User | null }> {
  if (mePromise) return mePromise;
  mePromise = fetchMeOnce().finally(() => {
    mePromise = null;
  });
  return mePromise;
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(
      "The server sent an unexpected response. Please try again in a moment.",
      response.status || 500,
    );
  }
}

function pickError(data: unknown, fallback: string): string {
  if (data && typeof data === "object" && "error" in data) {
    const value = (data as { error?: unknown }).error;
    if (typeof value === "string" && value) return value;
  }
  return fallback;
}

async function ensureCsrf(): Promise<void> {
  if (csrfToken) return;
  if (!csrfPromise) {
    csrfPromise = fetchMeRaw()
      .then(() => undefined)
      .finally(() => {
        csrfPromise = null;
      });
  }
  return csrfPromise;
}

type RequestOptions = {
  method?: "GET" | "POST";
  body?: unknown;
};

async function doRequest<T>(path: string, options: RequestOptions = {}, canRetry = true): Promise<T> {
  const method = options.method ?? "GET";
  if (isOffline()) throw offlineError();
  if (method !== "GET") {
    await ensureCsrf();
  }

  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") headers["X-CSRF-Token"] = csrfToken;

  const init: RequestInit = {
    method,
    headers,
    credentials: "same-origin",
    cache: "no-store",
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  };

  let response: Response | null = null;
  const attempts = method === "GET" ? 2 : 1;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      response = await fetchWithTimeout(
        `/api${path}`,
        init,
        method === "GET" ? GET_TIMEOUT_MS : POST_TIMEOUT_MS,
      );
      lastError = null;
      break;
    } catch (error) {
      lastError = error;
      if (isOffline()) throw offlineError();
      if (attempt + 1 < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 700));
        if (isOffline()) throw offlineError();
      }
    }
  }
  if (!response) throw networkError(lastError);

  captureToken(response);
  const data = await readJson(response);

  if (response.status === 419 && canRetry) {
    csrfToken = "";
    await ensureCsrf();
    return doRequest<T>(path, options, false);
  }

  if (!response.ok) {
    if (response.status === 419) {
      throw new ApiError("Your session expired. Refresh the page and try again.", 419);
    }
    throw new ApiError(pickError(data, "The request could not be completed."), response.status);
  }

  return data as T;
}

function request<T>(path: string, options: RequestOptions = {}, canRetry = true): Promise<T> {
  const method = options.method ?? "GET";
  if (method !== "GET") return doRequest<T>(path, options, canRetry);
  const existing = inflightGets.get(path);
  if (existing) return existing as Promise<T>;
  const run = doRequest<T>(path, options, canRetry);
  inflightGets.set(path, run);
  run.finally(() => inflightGets.delete(path)).catch(() => undefined);
  return run;
}

export const api = {
  me: (): Promise<{ user: User | null }> => fetchMeRaw(),

  // Students send only `role` + `username` (student number); staff also send `password`.
  login: (role: Role, username: string, password?: string): Promise<{ user: User }> =>
    request("/auth/login.php", {
      method: "POST",
      body: password === undefined ? { role, username } : { role, username, password },
    }),

  register: (username: string): Promise<{ user: User }> =>
    request("/auth/register.php", {
      method: "POST",
      body: { username },
    }),

  // Employees request an account; an admin must approve it before sign-in.
  registerEmployee: (
    username: string,
    fullName: string,
    password: string,
  ): Promise<{ request: EmployeeRequest }> =>
    request("/auth/register.php", {
      method: "POST",
      body: { role: "employee", username, fullName, password },
    }),

  logout: async (): Promise<{ ok: boolean }> => {
    try {
      return await request("/auth/logout.php", { method: "POST", body: {} });
    } finally {
      // The server destroys the session (and its CSRF token) on logout. Drop
      // the cached token so the next signed-out POST first fetches a fresh
      // anonymous session + token from /auth/me.php.
      csrfToken = "";
    }
  },

  catalog: (): Promise<Catalog> => request("/menu.php"),

  createOrder: (items: OrderDraftLine[]): Promise<{ order: Order }> =>
    request("/orders/create.php", { method: "POST", body: { items } }),

  listOrders: (limit = 20, status?: OrderStatus, offset = 0): Promise<{ orders: Order[] }> => {
    const query =
      `limit=${limit}` +
      (offset > 0 ? `&offset=${offset}` : "") +
      (status ? `&status=${encodeURIComponent(status)}` : "");
    return request(`/orders/list.php?${query}`);
  },

  updateOrderStatus: (orderId: number, status: OrderStatus): Promise<{ order: Order }> =>
    request("/orders/status.php", { method: "POST", body: { orderId, status } }),

  overview: (): Promise<AdminOverview> => request("/admin/overview.php"),

  setMenuAvailability: (
    itemId: string,
    available: boolean,
  ): Promise<{ item: { id: string; name: string; available: boolean } }> =>
    request("/admin/menu.php", { method: "POST", body: { itemId, available } }),

  deleteShop: (itemId: string): Promise<{ ok: boolean; deleted: string }> =>
    request("/admin/menu.php", { method: "POST", body: { itemId, delete: true } }),

  reviewRequest: (
    type: "employee" | "shop",
    id: number,
    action: "approve" | "reject",
  ): Promise<{ ok: boolean; request: EmployeeRequest | ShopRequest }> =>
    request("/admin/requests.php", { method: "POST", body: { type, id, action } }),

  // Employee workspace: own shop requests + approved shops with their products.
  employeeWorkspace: (): Promise<EmployeeWorkspace> => request("/employee/shops.php"),

  requestShop: (input: {
    name: string;
    category: string;
    image: string;
  }): Promise<{ request: ShopRequest }> =>
    request("/employee/shops.php", {
      method: "POST",
      body: { action: "request", ...input },
    }),

  createProduct: (input: {
    shopId: string;
    name: string;
    price: number;
    image: string;
    sides: OptionInput[];
    extras: OptionInput[];
  }): Promise<{ product: EmployeeShopProduct }> =>
    request("/employee/shops.php", {
      method: "POST",
      body: { action: "create-product", ...input },
    }),
};

export function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString([], { day: "numeric", month: "short" });
}

export function orderSummary(order: Order): string {
  return order.items
    .map((line) => `${line.qty}× ${line.name}`)
    .join(" · ");
}
