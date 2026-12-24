import { DEFAULT_DIR, DEFAULT_LIMIT, DEFAULT_SORT, type OrderStatus, type SortDir, type SortField } from './urlState';

export type Order = {
  id: number;
  customer: string;
  status: OrderStatus;
  total: number;
  createdAt: string;
};

export type OrdersPage = { items: Order[]; total: number; nextCursor: string | null };

export type View = {
  q?: string;
  status?: OrderStatus | '';
  from?: string;
  to?: string;
  sort?: SortField | string;
  dir?: SortDir;
};

export type OrdersParams = {
  q?: string;
  status?: OrderStatus | '';
  from?: string;
  to?: string;
  sort?: SortField;
  dir?: SortDir;
  cursor?: string | null;
  limit?: number;
};

export function ordersUrl(params: OrdersParams = {}): string {
  const sp = new URLSearchParams();
  const q = params.q?.trim();
  if (q) sp.set('q', q);
  if (params.status) sp.set('status', params.status);
  if (params.from) sp.set('from', params.from);
  if (params.to) sp.set('to', params.to);
  const sort = params.sort ?? DEFAULT_SORT;
  const dir = params.dir ?? DEFAULT_DIR;
  if (sort !== DEFAULT_SORT || dir !== DEFAULT_DIR) {
    sp.set('sort', sort);
    sp.set('dir', dir);
  }
  if (params.cursor) sp.set('cursor', params.cursor);
  if (params.limit && params.limit !== DEFAULT_LIMIT) sp.set('limit', String(params.limit));
  const query = sp.toString();
  return `/api/orders${query ? `?${query}` : ''}`;
}

export async function fetchOrders(params: OrdersParams = {}, signal?: AbortSignal): Promise<OrdersPage> {
  const res = await fetch(ordersUrl(params), signal ? { signal } : undefined);
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.json();
}

export async function deleteOrder(id: number): Promise<void> {
  const res = await fetch(`/api/orders/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`Delete failed: ${res.status}`);
}

export function exportUrl(view: View = {}): string {
  const params = new URLSearchParams();
  const q = view.q?.trim();
  if (q) params.set('q', q);
  if (view.status) params.set('status', view.status);
  if (view.from) params.set('from', view.from);
  if (view.to) params.set('to', view.to);
  if (view.sort) params.set('sort', view.sort);
  if (view.dir) params.set('dir', view.dir);
  const query = params.toString();
  return `/api/orders/export${query ? `?${query}` : ''}`;
}

export async function downloadCsv(view: View = {}): Promise<void> {
  const res = await fetch(exportUrl(view));
  if (!res.ok) throw new Error(`Export failed: ${res.status}`);
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = 'orders.csv';
  link.click();
  URL.revokeObjectURL(url);
}
