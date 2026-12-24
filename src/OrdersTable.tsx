import type { Order } from './api';
import type { SortDir, SortField } from './urlState';

const COLUMNS: { key: SortField; label: string }[] = [
  { key: 'id', label: 'ID' },
  { key: 'customer', label: 'Customer' },
  { key: 'status', label: 'Status' },
  { key: 'total', label: 'Total' },
  { key: 'createdAt', label: 'Created' },
];

type Props = {
  orders: Order[];
  selected: Set<number>;
  onToggle: (id: number) => void;
  onToggleAll: () => void;
  onDelete: (order: Order) => void;
  sort?: SortField;
  dir?: SortDir;
  onSort?: (field: SortField) => void;
  busy?: boolean;
};

export function OrdersTable({
  orders,
  selected,
  onToggle,
  onToggleAll,
  onDelete,
  sort,
  dir,
  onSort,
  busy = false,
}: Props) {
  const allSelected = orders.length > 0 && orders.every((o) => selected.has(o.id));

  return (
    <table aria-busy={busy} className={busy ? 'orders-table is-busy' : 'orders-table'}>
      <thead>
        <tr>
          <th>
            <input
              type="checkbox"
              aria-label="Select all"
              checked={allSelected}
              disabled={busy || orders.length === 0}
              onChange={onToggleAll}
            />
          </th>
          {COLUMNS.map((col) => {
            const isSorted = sort === col.key;
            const ariaSort = onSort
              ? isSorted
                ? dir === 'desc'
                  ? 'descending'
                  : 'ascending'
                : 'none'
              : undefined;
            return (
              <th key={col.key} aria-sort={ariaSort}>
                {onSort ? (
                  <button
                    type="button"
                    className={isSorted ? 'sort-btn is-active' : 'sort-btn'}
                    onClick={() => onSort(col.key)}
                  >
                    {col.label}
                    <span aria-hidden="true" className="sort-indicator">
                      {isSorted ? (dir === 'desc' ? ' ↓' : ' ↑') : ''}
                    </span>
                  </button>
                ) : (
                  col.label
                )}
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
                disabled={busy}
                onChange={() => onToggle(o.id)}
              />
            </td>
            <td>{o.id}</td>
            <td>{o.customer}</td>
            <td>{o.status}</td>
            <td>{o.total.toFixed(2)}</td>
            <td>{o.createdAt}</td>
            <td>
              <button type="button" disabled={busy} onClick={() => onDelete(o)}>
                Delete
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
