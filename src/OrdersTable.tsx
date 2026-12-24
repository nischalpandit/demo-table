import type { Order } from './api';
import type { SortDir, SortKey } from './useUrlView';

type Props = {
  orders: Order[];
  selected: Set<number>;
  sort: SortKey;
  dir: SortDir;
  onSort: (column: SortKey) => void;
  onToggle: (id: number) => void;
  onToggleAll: () => void;
  onDelete: (order: Order) => void;
};

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'id', label: 'ID' },
  { key: 'customer', label: 'Customer' },
  { key: 'status', label: 'Status' },
  { key: 'total', label: 'Total' },
  { key: 'createdAt', label: 'Created' },
];

export function OrdersTable({ orders, selected, sort, dir, onSort, onToggle, onToggleAll, onDelete }: Props) {
  const allSelected = orders.length > 0 && orders.every((o) => selected.has(o.id));
  return (
    <table>
      <thead>
        <tr>
          <th>
            <input type="checkbox" aria-label="Select all" checked={allSelected} onChange={onToggleAll} />
          </th>
          {COLUMNS.map(({ key, label }) => {
            const active = key === sort;
            return (
              <th key={key} aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                <button type="button" onClick={() => onSort(key)}>
                  {label}
                  {active && (dir === 'asc' ? ' ▲' : ' ▼')}
                </button>
              </th>
            );
          })}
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
