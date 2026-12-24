import { fireEvent, render, screen } from '@testing-library/react';
import { OrdersTable } from './OrdersTable';

const orders = [
  { id: 1, customer: 'Alice', status: 'paid' as const, total: 12.5, createdAt: '2025-01-02' },
  { id: 2, customer: 'Bob', status: 'shipped' as const, total: 40, createdAt: '2025-02-03' },
];

const renderTable = (selected = new Set<number>()) => {
  const handlers = { onSort: vi.fn(), onToggle: vi.fn(), onToggleAll: vi.fn(), onDelete: vi.fn() };
  render(<OrdersTable orders={orders} selected={selected} sort="total" dir="desc" {...handlers} />);
  return handlers;
};

describe('OrdersTable', () => {
  it('renders one row per order', () => {
    renderTable();
    expect(screen.getAllByRole('row')).toHaveLength(3);
  });

  it('formats totals with two decimals', () => {
    renderTable();
    expect(screen.getByText('40.00')).toBeTruthy();
  });

  it('reports row selection and select all', () => {
    const { onToggle, onToggleAll } = renderTable();
    fireEvent.click(screen.getByLabelText('Select order 2'));
    fireEvent.click(screen.getByLabelText('Select all'));
    expect(onToggle).toHaveBeenCalledWith(2);
    expect(onToggleAll).toHaveBeenCalled();
  });

  it('checks the header box only when every row is selected', () => {
    renderTable(new Set([1, 2]));
    expect((screen.getByLabelText('Select all') as HTMLInputElement).checked).toBe(true);
  });

  it('reports which order was deleted', () => {
    const { onDelete } = renderTable();
    fireEvent.click(screen.getAllByText('Delete')[0]);
    expect(onDelete).toHaveBeenCalledWith(orders[0]);
  });

  it('marks the sorted column and reports header clicks', () => {
    const { onSort } = renderTable();
    expect(screen.getByRole('columnheader', { name: /Total/ }).getAttribute('aria-sort')).toBe('descending');
    expect(screen.getByRole('columnheader', { name: /Customer/ }).getAttribute('aria-sort')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Customer' }));
    expect(onSort).toHaveBeenCalledWith('customer');
  });
});
