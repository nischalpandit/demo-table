import type { Order } from './api';

type Props = {
  orders: Order[];
  selected: Set<number>;
  onToggle: (id: number) => void;
  onToggleAll: () => void;
  onDelete: (order: Order) => void;
};

export function OrdersTable({ orders, selected, onToggle, onToggleAll, onDelete }: Props) {
  const allSelected = orders.length > 0 && orders.every((o) => selected.has(o.id));
  return (
    <table>
      <thead>
        <tr>
          <th>
            <input type="checkbox" aria-label="Select all" checked={allSelected} onChange={onToggleAll} />
          </th>
          <th>ID</th>
          <th>Customer</th>
          <th>Status</th>
          <th>Total</th>
          <th>Created</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {orders.map((o) => (
          <tr key={o.id}>
            <td>
              <input
                type="checkbox"
                aria-label={`Select order ${o.id}`}
                checked={selected.has(o.id)}
                onChange={() => onToggle(o.id)}
              />
            </td>
            <td>{o.id}</td>
            <td>{o.customer}</td>
            <td>{o.status}</td>
            <td>{o.total.toFixed(2)}</td>
            <td>{o.createdAt}</td>
            <td>
              <button onClick={() => onDelete(o)}>Delete</button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
