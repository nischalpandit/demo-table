import { render, screen } from '@testing-library/react';
import { OrdersTable } from './OrdersTable';

const orders = [
  { id: 1, customer: 'Alice', status: 'paid' as const, total: 12.5, createdAt: '2025-01-02' },
  { id: 2, customer: 'Bob', status: 'shipped' as const, total: 40, createdAt: '2025-02-03' },
];

describe('OrdersTable', () => {
  it('renders one row per order', () => {
    render(<OrdersTable orders={orders} />);
    expect(screen.getAllByRole('row')).toHaveLength(3);
  });

  it('formats totals with two decimals', () => {
    render(<OrdersTable orders={orders} />);
    expect(screen.getByText('40.00')).toBeTruthy();
  });
});
