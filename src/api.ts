import type { View } from './useUrlView';

export type Order = {
  id: number;
  customer: string;
  status: 'pending' | 'paid' | 'shipped' | 'cancelled';
  total: number;
  createdAt: string;
};

export const STATUSES: Order['status'][] = ['pending', 'paid', 'shipped', 'cancelled'];

export type OrdersPage = { items: Order[]; total: number; nextCursor: string | null };

export type Summary = { count: number; amount: number };

function toQuery(view: Partial<View>): string {
  const params = new URLSearchParams();
  if (view.q) params.set('q', view.q);
  if (view.customer) params.set('customer', view.customer);
  if (view.status) params.set('status', view.status);
  if (view.from) params.set('from', view.from);
  if (view.to) params.set('to', view.to);
  if (view.sort) params.set('sort', view.sort);
  if (view.dir) params.set('dir', view.dir);
  if (view.page) params.set('page', String(view.page));
  if (view.pageSize) params.set('limit', String(view.pageSize));
  const query = params.toString();
  return query ? `?${query}` : '';
}

export async function fetchOrders(view: Partial<View> = {}): Promise<OrdersPage> {
  const res = await fetch(`/api/orders${toQuery(view)}`);
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.json();
}

/** How many orders match the filters, across all pages, and the sum of their totals. */
export async function fetchSummary(view: Partial<View> = {}): Promise<Summary> {
  const { q, customer, status, from, to } = view;
  const res = await fetch(`/api/orders/summary${toQuery({ q, customer, status, from, to })}`);
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.json();
}

export async function deleteOrder(id: number): Promise<void> {
  const res = await fetch(`/api/orders/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`Delete failed: ${res.status}`);
}

/** With a page in the view only that page is exported; without one, every matching row. */
export function exportUrl(view: Partial<View> = {}): string {
  return `/api/orders/export${toQuery(view)}`;
}

export async function downloadCsv(view: Partial<View> = {}): Promise<void> {
  const res = await fetch(exportUrl(view));
  if (!res.ok) throw new Error(`Export failed: ${res.status}`);
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = 'orders.csv';
  link.click();
  URL.revokeObjectURL(url);
}
