export type Order = {
  id: number;
  customer: string;
  status: 'pending' | 'paid' | 'shipped' | 'cancelled';
  total: number;
  createdAt: string;
};

export type OrdersPage = { items: Order[]; total: number; nextCursor: string | null };

export type View = { q?: string; sort?: string; dir?: 'asc' | 'desc' };

export async function fetchOrders(): Promise<OrdersPage> {
  const res = await fetch('/api/orders');
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.json();
}

export async function deleteOrder(id: number): Promise<void> {
  const res = await fetch(`/api/orders/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`Delete failed: ${res.status}`);
}

export function exportUrl(view: View = {}): string {
  const params = new URLSearchParams();
  if (view.q) params.set('q', view.q);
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
