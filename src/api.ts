export type Order = {
  id: number;
  customer: string;
  status: 'pending' | 'paid' | 'shipped' | 'cancelled';
  total: number;
  createdAt: string;
};

export type OrdersPage = { items: Order[]; total: number; nextCursor: string | null };

export async function fetchOrders(): Promise<OrdersPage> {
  const res = await fetch('/api/orders');
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.json();
}
