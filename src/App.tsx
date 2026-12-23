import { useQuery } from '@tanstack/react-query';
import { fetchOrders } from './api';
import { OrdersTable } from './OrdersTable';

export function App() {
  const { data, error } = useQuery({ queryKey: ['orders'], queryFn: fetchOrders });

  if (error) return <p role="alert">{error.message}</p>;
  return (
    <main>
      <h1>Orders</h1>
      <p>
        Showing {data?.items.length ?? 0} of {data?.total ?? 0}
      </p>
      <OrdersTable orders={data?.items ?? []} />
    </main>
  );
}
