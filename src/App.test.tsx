import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from './App';
import { exportUrl, type Order } from './api';

const makeOrders = (count = 3): Order[] =>
  Array.from({ length: count }, (_, idx) => {
    const id = idx + 1;
    return {
      id,
      customer: `Customer ${id}`,
      status: id % 2 === 0 ? 'shipped' : 'paid',
      total: id * 10,
      createdAt: `2025-01-${String((idx % 28) + 1).padStart(2, '0')}`,
    };
  });

let serverOrders: Order[] = makeOrders();
let fetchMock: ReturnType<typeof vi.fn>;

const encodeCursor = (offset: number) => `offset_${offset}`;
const decodeCursor = (cursor: string) => {
  const match = /^offset_(\d+)$/.exec(cursor);
  if (!match) return null;
  return Number(match[1]);
};

function createMockFetch() {
  return vi.fn(async (url: string, init?: { method?: string; signal?: AbortSignal }) => {
    if (init?.method === 'DELETE') {
      const id = Number(url.split('/').pop());
      serverOrders = serverOrders.filter((o) => o.id !== id);
      return { ok: true, status: 204 };
    }

    const parsed = new URL(url, 'http://localhost');

    if (parsed.pathname === '/api/orders/export') {
      return {
        ok: true,
        status: 200,
        blob: async () => new Blob(['id,customer,status,total,createdAt\n'], { type: 'text/csv' }),
      };
    }

    const q = (parsed.searchParams.get('q') ?? '').trim().toLowerCase();
    const status = (parsed.searchParams.get('status') ?? '').trim().toLowerCase();
    const from = (parsed.searchParams.get('from') ?? '').trim();
    const to = (parsed.searchParams.get('to') ?? '').trim();
    const sort = (parsed.searchParams.get('sort') ?? 'id') as keyof Order;
    const dir = parsed.searchParams.get('dir') === 'desc' ? -1 : 1;
    const limit = Math.min(Number(parsed.searchParams.get('limit') ?? 20) || 20, 100);
    const cursorParam = parsed.searchParams.get('cursor');

    let offset = 0;
    if (cursorParam) {
      const decoded = decodeCursor(cursorParam);
      if (decoded === null) return { ok: false, status: 400 };
      offset = decoded;
    }

    const filtered = serverOrders
      .filter((o) => {
        if (q && !o.customer.toLowerCase().includes(q) && String(o.id) !== q) return false;
        if (status && o.status !== status) return false;
        if (from && o.createdAt < from) return false;
        if (to && o.createdAt > to) return false;
        return true;
      })
      .sort((a, b) => (a[sort] < b[sort] ? -dir : a[sort] > b[sort] ? dir : 0));

    const items = filtered.slice(offset, offset + limit);
    const end = offset + items.length;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        items,
        total: filtered.length,
        nextCursor: end < filtered.length ? encodeCursor(end) : null,
      }),
    };
  });
}

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  serverOrders = makeOrders();
  fetchMock = createMockFetch();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const renderApp = async (expectedText = 'Customer 1') => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  );
  if (expectedText) {
    await screen.findByText(expectedText);
  }
  return client;
};

const deleteCalls = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE');

describe('App', () => {
  it('shows the orders and the total count', async () => {
    await renderApp();
    expect(screen.getByText('Showing 3 of 3')).toBeTruthy();
  });

  it('removes a deleted row at once and can undo it', async () => {
    await renderApp();
    fireEvent.click(screen.getAllByText('Delete')[0]);
    expect(screen.queryByText('Customer 1')).toBeNull();
    expect(screen.getByText('Showing 2 of 2')).toBeTruthy();

    fireEvent.click(screen.getByText('Undo'));
    expect(screen.getByText('Customer 1')).toBeTruthy();
    expect(screen.getByText('Showing 3 of 3')).toBeTruthy();
    expect(deleteCalls()).toHaveLength(0);
  });

  it('sends the delete request once the undo window has passed', async () => {
    await renderApp();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.click(screen.getAllByText('Delete')[0]);
    expect(deleteCalls()).toHaveLength(0);
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(deleteCalls()).toHaveLength(1);
    expect(deleteCalls()[0][0]).toBe('/api/orders/1');
  });

  it('deletes all selected rows in one action', async () => {
    await renderApp();
    fireEvent.click(screen.getByLabelText('Select order 1'));
    fireEvent.click(screen.getByLabelText('Select order 3'));
    fireEvent.click(screen.getByText('Delete selected (2)'));
    await waitFor(() => expect(deleteCalls()).toHaveLength(2));
    await waitFor(() => expect(screen.queryByText('Customer 3')).toBeNull());
    expect(screen.getByText('Customer 2')).toBeTruthy();
    expect(screen.getByText('Delete selected (0)')).toBeTruthy();
  });

  it('selects and clears every visible row with the header checkbox', async () => {
    await renderApp();
    fireEvent.click(screen.getByLabelText('Select all'));
    expect(screen.getByText('Delete selected (3)')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Select all'));
    expect(screen.getByText('Delete selected (0)')).toBeTruthy();
  });

  it('pages through all orders using Next, Previous, First, and rows per page', async () => {
    serverOrders = makeOrders(45);
    await renderApp('Customer 1');

    expect(screen.getByText('Showing 20 of 45')).toBeTruthy();
    expect(screen.getByText('Page 1 of 3')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Previous' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'First' }) as HTMLButtonElement).disabled).toBe(true);

    // Go to Page 2
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Customer 21');
    expect(screen.getByText('Page 2 of 3')).toBeTruthy();
    expect(window.location.search).toBe('?cursor=offset_20');

    // Go to Page 3 (last page)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Customer 41');
    expect(screen.getByText('Showing 5 of 45')).toBeTruthy();
    expect(screen.getByText('Page 3 of 3')).toBeTruthy();
    expect(window.location.search).toBe('?cursor=offset_40');
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true);

    // Go back with Previous
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    await screen.findByText('Customer 21');
    expect(screen.getByText('Page 2 of 3')).toBeTruthy();
    expect(window.location.search).toBe('?cursor=offset_20');

    // Jump back to First
    fireEvent.click(screen.getByRole('button', { name: 'First' }));
    await screen.findByText('Customer 1');
    expect(screen.getByText('Page 1 of 3')).toBeTruthy();
    expect(window.location.search).toBe('');

    // Change rows per page to 50 to see all 45 orders at once
    fireEvent.change(screen.getByLabelText('Rows per page'), { target: { value: '50' } });
    await screen.findByText('Showing 45 of 45');
    expect(screen.getByText('Page 1 of 1')).toBeTruthy();
    expect(window.location.search).toBe('?limit=50');
  });

  it('searches orders, updates URL, and resets pagination to page 1', async () => {
    serverOrders = makeOrders(45);
    await renderApp('Customer 1');

    // Navigate to page 2 first
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Customer 21');
    expect(window.location.search).toBe('?cursor=offset_20');

    // Type search query
    const input = screen.getByLabelText('Search orders');
    fireEvent.change(input, { target: { value: 'Customer 42' } });
    await screen.findByText('Customer 42');
    expect(screen.getByText('Showing 1 of 1')).toBeTruthy();
    expect(window.location.search).toBe('?q=Customer+42');

    // Clear search
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await screen.findByText('Customer 1');
    expect(window.location.search).toBe('');
  });

  it('sorts by column, toggles direction, updates URL, and resets pagination', async () => {
    serverOrders = makeOrders(25);
    await renderApp('Customer 1');

    // Go to page 2
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Customer 21');

    // Sort by Total ascending -> resets to page 1
    fireEvent.click(screen.getByRole('button', { name: 'Total' }));
    await screen.findByText('Customer 1');
    expect(window.location.search).toBe('?sort=total&dir=asc');
    expect(screen.getByRole('columnheader', { name: 'Total' }).getAttribute('aria-sort')).toBe('ascending');

    // Toggle Total to descending
    fireEvent.click(screen.getByRole('button', { name: 'Total' }));
    await screen.findByText('Customer 25');
    expect(window.location.search).toBe('?sort=total&dir=desc');
    expect(screen.getByRole('columnheader', { name: 'Total' }).getAttribute('aria-sort')).toBe('descending');
  });

  it('restores shared state from the URL and responds to browser back/forward (popstate)', async () => {
    serverOrders = makeOrders(45);
    window.history.replaceState(null, '', '/?status=paid&sort=total&dir=desc&cursor=offset_20');

    await renderApp('Customer 5');
    expect((screen.getByLabelText('Status') as HTMLSelectElement).value).toBe('paid');
    expect(screen.getByRole('columnheader', { name: 'Total' }).getAttribute('aria-sort')).toBe('descending');
    // Since opened directly at a shared cursor, Previous is disabled while First is enabled
    expect((screen.getByRole('button', { name: 'Previous' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'First' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText(/Page \d+ of/)).toBeNull();

    // Simulate popstate navigating back to another URL
    act(() => {
      window.history.replaceState(null, '', '/?q=Customer+2&status=shipped');
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    });
    await screen.findByText('Customer 2');
    expect((screen.getByLabelText('Search orders') as HTMLInputElement).value).toBe('Customer 2');
    expect((screen.getByLabelText('Status') as HTMLSelectElement).value).toBe('shipped');
  });

  it('exports only the active search and sort view', async () => {
    serverOrders = makeOrders(45);
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:mock');
    URL.revokeObjectURL = vi.fn();
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    try {
      window.history.replaceState(null, '', '/?status=paid&sort=total&dir=desc&cursor=offset_20');
      await renderApp('Customer 5');

      fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
      await waitFor(() => {
        const exportCall = fetchMock.mock.calls.find(([u]) => String(u).startsWith('/api/orders/export'));
        expect(exportCall?.[0]).toBe('/api/orders/export?status=paid&sort=total&dir=desc');
      });
      expect(clickSpy).toHaveBeenCalled();
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
    }
  });

  it('supports delete and undo while a filter and sort are active', async () => {
    serverOrders = makeOrders(10);
    window.history.replaceState(null, '', '/?status=paid&sort=total&dir=desc');
    await renderApp('Customer 9');

    expect(screen.getByText('Showing 5 of 5')).toBeTruthy();
    fireEvent.click(screen.getAllByText('Delete')[0]);
    expect(screen.queryByText('Customer 9')).toBeNull();
    expect(screen.getByText('Showing 4 of 4')).toBeTruthy();

    fireEvent.click(screen.getByText('Undo'));
    expect(screen.getByText('Customer 9')).toBeTruthy();
    expect(screen.getByText('Showing 5 of 5')).toBeTruthy();
  });

  it('does not match status in search and offers a one-click status filter switch', async () => {
    serverOrders = [
      { id: 1, customer: 'Carla', status: 'pending', total: 50, createdAt: '2025-03-10' },
      { id: 2, customer: 'Alice', status: 'paid', total: 75, createdAt: '2025-03-15' },
    ];
    await renderApp('Carla');

    const input = screen.getByLabelText('Search orders');
    fireEvent.change(input, { target: { value: 'pending' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => expect(screen.getByText('Showing 0 of 0')).toBeTruthy());
    expect((screen.getByLabelText('Status') as HTMLSelectElement).value).toBe('');

    fireEvent.click(screen.getByRole('button', { name: 'Filter by status: Pending' }));
    await waitFor(() => expect(screen.getByText('Showing 1 of 1')).toBeTruthy());
    expect((screen.getByLabelText('Search orders') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Status') as HTMLSelectElement).value).toBe('pending');
    expect(window.location.search).toBe('?status=pending');

    // Switching status cleanly switches to Paid without any conflicting search query
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'paid' } });
    await screen.findByText('Alice');
    expect(screen.getByText('Showing 1 of 1')).toBeTruthy();
    expect(window.location.search).toBe('?status=paid');
  });

  it('sums the totals of rows on the current page without extra requests and stays in sync on delete/undo', async () => {
    serverOrders = makeOrders(25); // page 1: ids 1..20 (sum 2100.00), page 2: ids 21..25 (sum 1150.00)
    await renderApp('Customer 1');

    expect(screen.getByText('Page total: 2100.00')).toBeTruthy();
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes('summary'))).toHaveLength(0);

    // Paging to page 2 shows page 2's sum with only a single /api/orders request
    const callsBeforeNext = fetchMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Customer 21');
    expect(screen.getByText('Page total: 1150.00')).toBeTruthy();
    expect(fetchMock.mock.calls.length).toBe(callsBeforeNext + 1);

    // Filter to paid orders only (odd IDs 1, 3, ..., 25 -> 13 orders on page 1, sum = 1690.00)
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'paid' } });
    await screen.findByText('Page total: 1690.00');

    // Delete first visible row (id 1, total 10) -> optimistic update to 1680.00, undo restores 1690.00
    fireEvent.click(screen.getAllByText('Delete')[0]);
    expect(screen.getByText('Page total: 1680.00')).toBeTruthy();
    fireEvent.click(screen.getByText('Undo'));
    expect(screen.getByText('Page total: 1690.00')).toBeTruthy();

    // Bulk delete id 1 (10) and id 3 (30) -> refetches page to 1650.00
    fireEvent.click(screen.getByLabelText('Select order 1'));
    fireEvent.click(screen.getByLabelText('Select order 3'));
    fireEvent.click(screen.getByText('Delete selected (2)'));
    await screen.findByText('Page total: 1650.00');
  });

  it('does not resurface a newly deleted row when flushing a previous delete', async () => {
    await renderApp('Customer 1');

    fireEvent.click(screen.getAllByText('Delete')[0]); // deletes Customer 1
    expect(screen.queryByText('Customer 1')).toBeNull();

    fireEvent.click(screen.getAllByText('Delete')[0]); // flushes Customer 1, optimistically deletes Customer 2
    await waitFor(() => expect(deleteCalls()).toHaveLength(1));
    expect(deleteCalls()[0][0]).toBe('/api/orders/1');
    expect(screen.queryByText('Customer 1')).toBeNull();
    expect(screen.queryByText('Customer 2')).toBeNull();
    expect(screen.getByText('Customer 3')).toBeTruthy();

    fireEvent.click(screen.getByText('Undo'));
    expect(screen.getByText('Customer 2')).toBeTruthy();
    expect(screen.queryByText('Customer 1')).toBeNull();
  });

  it('ignores stale out-of-order responses from slower earlier requests', async () => {
    let resolveSlow!: (value: unknown) => void;
    const slowPromise = new Promise((resolve) => {
      resolveSlow = resolve;
    });

    fetchMock.mockImplementation((url: string) => {
      const parsed = new URL(url, 'http://localhost');
      const q = parsed.searchParams.get('q') ?? '';
      if (q === 'slow') {
        return slowPromise;
      }
      if (q === 'fast') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            items: [{ id: 99, customer: 'Fast Winner', status: 'paid', total: 99, createdAt: '2025-01-01' }],
            total: 1,
            nextCursor: null,
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ items: makeOrders(1), total: 1, nextCursor: null }),
      });
    });

    await renderApp('Customer 1');

    // Trigger slow search via form submit
    const input = screen.getByLabelText('Search orders');
    fireEvent.change(input, { target: { value: 'slow' } });
    fireEvent.submit(input.closest('form')!);

    // Trigger fast search before slow finishes
    fireEvent.change(input, { target: { value: 'fast' } });
    fireEvent.submit(input.closest('form')!);
    await screen.findByText('Fast Winner');

    // Now resolve the slow earlier request and ensure it does not overwrite Fast Winner
    await act(async () => {
      resolveSlow({
        ok: true,
        status: 200,
        json: async () => ({
          items: [{ id: 88, customer: 'Stale Loser', status: 'paid', total: 1, createdAt: '2025-01-01' }],
          total: 1,
          nextCursor: null,
        }),
      });
    });

    expect(screen.getByText('Fast Winner')).toBeTruthy();
    expect(screen.queryByText('Stale Loser')).toBeNull();
  });

  it('recovers from a bad cursor in a shared URL with Reset view', async () => {
    window.history.replaceState(null, '', '/?cursor=%%%');
    await renderApp('');
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Reset view' }));
    await screen.findByText('Customer 1');
    expect(window.location.search).toBe('');
  });

  it('filters by customer search, status, and date range, syncs URL, and exports the filtered view', async () => {
    serverOrders = [
      { id: 1, customer: 'Carla', status: 'pending', total: 50, createdAt: '2025-01-10' },
      { id: 2, customer: 'Carla', status: 'pending', total: 75, createdAt: '2025-03-15' },
      { id: 3, customer: 'Carla', status: 'paid', total: 90, createdAt: '2025-03-20' },
      { id: 4, customer: 'Alice', status: 'pending', total: 40, createdAt: '2025-03-18' },
      { id: 5, customer: 'Carla', status: 'pending', total: 120, createdAt: '2025-08-01' },
    ];
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:mock');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    try {
      await renderApp('Alice');

      fireEvent.change(screen.getByLabelText('Search orders'), { target: { value: 'Carla' } });
      fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'pending' } });
      fireEvent.change(screen.getByLabelText('From date'), { target: { value: '2025-02-01' } });
      fireEvent.change(screen.getByLabelText('To date'), { target: { value: '2025-06-30' } });

      await waitFor(() => expect(screen.getByText('Showing 1 of 1')).toBeTruthy());
      expect(screen.getByText('75.00')).toBeTruthy();
      expect(screen.queryByText('50.00')).toBeNull();
      expect(screen.queryByText('90.00')).toBeNull();
      expect(screen.queryByText('40.00')).toBeNull();
      expect(screen.queryByText('120.00')).toBeNull();
      expect(window.location.search).toBe('?q=Carla&status=pending&from=2025-02-01&to=2025-06-30');

      fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
      await waitFor(() => {
        const exportCall = fetchMock.mock.calls.find(([u]) => String(u).startsWith('/api/orders/export'));
        expect(exportCall?.[0]).toBe('/api/orders/export?q=Carla&status=pending&from=2025-02-01&to=2025-06-30');
      });

      fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
      await waitFor(() => expect(screen.getByText('Showing 5 of 5')).toBeTruthy());
      expect(window.location.search).toBe('');
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
    }
  });
});

describe('exportUrl', () => {
  it('has no query string for the default view', () => {
    expect(exportUrl()).toBe('/api/orders/export');
  });

  it('carries search, status, date range, and sort', () => {
    expect(exportUrl({ q: 'alice', sort: 'total', dir: 'desc' })).toBe('/api/orders/export?q=alice&sort=total&dir=desc');
    expect(
      exportUrl({ q: 'carla', status: 'pending', from: '2025-02-01', to: '2025-06-30', sort: 'total', dir: 'desc' }),
    ).toBe('/api/orders/export?q=carla&status=pending&from=2025-02-01&to=2025-06-30&sort=total&dir=desc');
  });
});
