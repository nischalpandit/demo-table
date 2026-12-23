import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from './App';
import { exportUrl } from './api';

const makeOrders = () =>
  [1, 2, 3].map((id) => ({
    id,
    customer: `Customer ${id}`,
    status: 'paid' as const,
    total: id * 10,
    createdAt: '2025-01-01',
  }));

let serverOrders = makeOrders();
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  serverOrders = makeOrders();
  fetchMock = vi.fn(async (url: string, init?: { method?: string }) => {
    if (init?.method === 'DELETE') {
      const id = Number(url.split('/').pop());
      serverOrders = serverOrders.filter((o) => o.id !== id);
      return { ok: true, status: 204 };
    }
    return { ok: true, status: 200, json: async () => ({ items: serverOrders, total: serverOrders.length, nextCursor: null }) };
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const renderApp = async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  );
  await screen.findByText('Customer 1');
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
});

describe('exportUrl', () => {
  it('has no query string for the default view', () => {
    expect(exportUrl()).toBe('/api/orders/export');
  });

  it('carries search and sort', () => {
    expect(exportUrl({ q: 'alice', sort: 'total', dir: 'desc' })).toBe('/api/orders/export?q=alice&sort=total&dir=desc');
  });
});
