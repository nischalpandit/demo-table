import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { deleteOrder, downloadCsv, fetchOrders } from './api';
import { OrdersTable } from './OrdersTable';
import { useDeleteWithUndo } from './useDeleteWithUndo';

export function App() {
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['orders'], queryFn: fetchOrders });
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const { pendingOrder, remove, undo } = useDeleteWithUndo();

  if (error) return <p role="alert">{error.message}</p>;

  const orders = data?.items ?? [];

  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const toggleAll = () =>
    setSelected((prev) => (orders.every((o) => prev.has(o.id)) ? new Set() : new Set(orders.map((o) => o.id))));

  const deleteSelected = async () => {
    await Promise.all([...selected].map(deleteOrder));
    setSelected(new Set());
    await queryClient.invalidateQueries({ queryKey: ['orders'] });
  };

  return (
    <main>
      <h1>Orders</h1>
      <p>
        Showing {orders.length} of {data?.total ?? 0}
      </p>
      <button onClick={() => downloadCsv()}>Export CSV</button>
      <button disabled={selected.size === 0} onClick={deleteSelected}>
        Delete selected ({selected.size})
      </button>
      {pendingOrder && (
        <p role="status">
          Order {pendingOrder.id} deleted. <button onClick={undo}>Undo</button>
        </p>
      )}
      <OrdersTable
        orders={orders}
        selected={selected}
        onToggle={toggle}
        onToggleAll={toggleAll}
        onDelete={remove}
      />
    </main>
  );
}
