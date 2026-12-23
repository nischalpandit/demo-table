import type { Order } from './api';

export function OrdersTable({ orders }: { orders: Order[] }) {
  return (
    <table>
      <thead>
        <tr>
          <th>ID</th>
          <th>Customer</th>
          <th>Status</th>
          <th>Total</th>
          <th>Created</th>
        </tr>
      </thead>
      <tbody>
        {orders.map((o) => (
          <tr key={o.id}>
            <td>{o.id}</td>
            <td>{o.customer}</td>
            <td>{o.status}</td>
            <td>{o.total.toFixed(2)}</td>
            <td>{o.createdAt}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
