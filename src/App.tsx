import { useEffect, useState } from 'react';
import { fetchOrders, type Order } from './api';
import { OrdersTable } from './OrdersTable';

export function App() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchOrders()
      .then((page) => {
        setOrders(page.items);
        setTotal(page.total);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p role="alert">{error}</p>;
  return (
    <main>
      <h1>Orders</h1>
      <p>
        Showing {orders.length} of {total}
      </p>
      <OrdersTable orders={orders} />
    </main>
  );
}
