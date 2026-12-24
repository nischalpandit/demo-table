import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from './App';
import { exportUrl, type Order } from './api';
import { DEFAULT_VIEW, parseView, serializeView, type View } from './useUrlView';

const makeOrders = (count = 3) =>
  Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    customer: `Customer ${i + 1}`,
    status: 'paid' as Order['status'],
    total: (i + 1) * 10,
    createdAt: '2025-01-01',
  }));

let serverOrders = makeOrders();
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  serverOrders = makeOrders();
  // A tiny fake of the API: honours page and limit, ignores search and sort (tests check the request instead).
  fetchMock = vi.fn(async (url: string, init?: { method?: string }) => {
    if (init?.method === 'DELETE') {
      const id = Number(url.split('/').pop());
      serverOrders = serverOrders.filter((o) => o.id !== id);
      return { ok: true, status: 204 };
    }
    if (url.startsWith('/api/orders/summary')) {
      const amount = serverOrders.reduce((sum, o) => sum + o.total, 0);
      return { ok: true, status: 200, json: async () => ({ count: serverOrders.length, amount }) };
    }
    if (url.startsWith('/api/orders/export')) {
      return { ok: true, status: 200, blob: async () => new Blob(['id\n']) };
    }
    const params = new URL(url, 'http://test').searchParams;
    const limit = Number(params.get('limit') ?? 20);
    const page = Number(params.get('page') ?? 1);
    const items = serverOrders.slice((page - 1) * limit, page * limit);
    return { ok: true, status: 200, json: async () => ({ items, total: serverOrders.length, nextCursor: null }) };
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const renderApp = async (firstRow = 'Customer 1') => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  );
  // Rows are table cells and the empty state is a paragraph; the dropdowns repeat customer names.
  await screen.findByText(firstRow, { selector: 'td, p' });
};

const deleteCalls = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE');
const listCalls = () => fetchMock.mock.calls.map(([url]) => url as string).filter((u) => u.startsWith('/api/orders?'));
const lastListParams = () => Object.fromEntries(new URL(listCalls().at(-1)!, 'http://test').searchParams);
const summaryCalls = () => fetchMock.mock.calls.map(([url]) => url as string).filter((u) => u.startsWith('/api/orders/summary'));
const amountText = (amount: number) =>
  `Total amount: ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const optionLabels = (label: string) =>
  [...(screen.getByLabelText(label) as HTMLSelectElement).options].map((o) => o.textContent);

describe('App', () => {
  it('shows the orders and the total count', async () => {
    await renderApp();
    expect(screen.getByText('Showing 1–3 of 3')).toBeTruthy();
  });

  it('removes a deleted row at once and can undo it', async () => {
    await renderApp();
    fireEvent.click(screen.getAllByText('Delete')[0]);
    expect(screen.queryByText('Customer 1', { selector: 'td' })).toBeNull();
    expect(screen.getByText('Showing 1–2 of 2')).toBeTruthy();

    fireEvent.click(screen.getByText('Undo'));
    expect(screen.getByText('Customer 1', { selector: 'td' })).toBeTruthy();
    expect(screen.getByText('Showing 1–3 of 3')).toBeTruthy();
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
    await waitFor(() => expect(screen.queryByText('Customer 3', { selector: 'td' })).toBeNull());
    expect(screen.getByText('Customer 2', { selector: 'td' })).toBeTruthy();
    expect(screen.getByText('Delete selected (0)')).toBeTruthy();
  });

  it('selects and clears every visible row with the header checkbox', async () => {
    await renderApp();
    fireEvent.click(screen.getByLabelText('Select all'));
    expect(screen.getByText('Delete selected (3)')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Select all'));
    expect(screen.getByText('Delete selected (0)')).toBeTruthy();
  });

  it('pages through every order and records the page in the URL', async () => {
    serverOrders = makeOrders(45);
    await renderApp();
    expect(screen.getByText('Page 1 of 3')).toBeTruthy();
    expect((screen.getByText('Previous') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByText('Next'));
    await screen.findByText('Customer 21', { selector: 'td' });
    expect(screen.getByText('Showing 21–40 of 45')).toBeTruthy();
    expect(window.location.search).toBe('?page=2');

    fireEvent.click(screen.getByText('Last'));
    await screen.findByText('Customer 45', { selector: 'td' });
    expect(screen.getByText('Showing 41–45 of 45')).toBeTruthy();
    expect((screen.getByText('Next') as HTMLButtonElement).disabled).toBe(true);
  });

  it('changes the page size and goes back to the first page', async () => {
    serverOrders = makeOrders(45);
    window.history.replaceState(null, '', '/?page=2');
    await renderApp('Customer 21');
    fireEvent.change(screen.getByLabelText('Rows per page'), { target: { value: '50' } });
    await screen.findByText('Customer 45', { selector: 'td' });
    expect(screen.getByText('Showing 1–45 of 45')).toBeTruthy();
    expect(window.location.search).toBe('?pageSize=50');
  });

  it('restores search, sort and page from a shared URL', async () => {
    serverOrders = makeOrders(45);
    window.history.replaceState(null, '', '/?q=cust&sort=total&dir=desc&page=2');
    await renderApp('Customer 21');
    expect(lastListParams()).toEqual({ q: 'cust', sort: 'total', dir: 'desc', page: '2', limit: '20' });
    expect((screen.getByLabelText('Search orders') as HTMLInputElement).value).toBe('cust');
    expect(screen.getByRole('columnheader', { name: /Total/ }).getAttribute('aria-sort')).toBe('descending');
  });

  it('moves to the last page when the shared URL points past the end', async () => {
    window.history.replaceState(null, '', '/?page=9');
    await renderApp();
    expect(window.location.search).toBe('');
  });

  it('sorts by a column, toggles direction and resets to page one', async () => {
    serverOrders = makeOrders(45);
    window.history.replaceState(null, '', '/?page=2');
    await renderApp('Customer 21');

    fireEvent.click(screen.getByRole('button', { name: 'Customer' }));
    await waitFor(() => expect(lastListParams()).toMatchObject({ sort: 'customer', dir: 'asc', page: '1' }));
    expect(window.location.search).toBe('?sort=customer');

    fireEvent.click(screen.getByRole('button', { name: /Customer/ }));
    await waitFor(() => expect(lastListParams()).toMatchObject({ sort: 'customer', dir: 'desc' }));
    expect(window.location.search).toBe('?sort=customer&dir=desc');
  });

  it('searches after typing pauses and resets to page one', async () => {
    serverOrders = makeOrders(45);
    window.history.replaceState(null, '', '/?page=2');
    await renderApp('Customer 21');

    fireEvent.change(screen.getByLabelText('Search orders'), { target: { value: 'alice' } });
    await waitFor(() => expect(window.location.search).toBe('?q=alice'));
    await waitFor(() => expect(lastListParams()).toMatchObject({ q: 'alice', page: '1' }));
  });

  it('follows Back and Forward', async () => {
    serverOrders = makeOrders(45);
    await renderApp();
    fireEvent.click(screen.getByText('Next'));
    await screen.findByText('Customer 21', { selector: 'td' });

    await act(async () => {
      window.history.back();
      await new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));
    });
    await screen.findByText('Customer 1', { selector: 'td' });
    expect(screen.getByText('Page 1 of 3')).toBeTruthy();
  });

  it('clears the selection when the page changes', async () => {
    serverOrders = makeOrders(45);
    await renderApp();
    fireEvent.click(screen.getByLabelText('Select order 1'));
    fireEvent.click(screen.getByText('Next'));
    await screen.findByText('Customer 21', { selector: 'td' });
    expect(screen.getByText('Delete selected (0)')).toBeTruthy();
  });

  it('exports only the page on screen with its search and sort', async () => {
    // jsdom has no blob URLs and cannot follow the download link.
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    serverOrders = makeOrders(120);
    window.history.replaceState(null, '', '/?q=cust&sort=total&dir=desc&page=2&pageSize=50');
    await renderApp('Customer 51');

    fireEvent.click(screen.getByText('Export page (CSV)'));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/api/orders/export?q=cust&sort=total&dir=desc&page=2&limit=50'),
    );
    await waitFor(() => expect(click).toHaveBeenCalled());
  });

  it("narrows to one customer's orders with a status in a date range, from page one", async () => {
    serverOrders = makeOrders(45).map((o) => (o.id === 25 ? { ...o, customer: 'Carla', status: 'pending' } : o));
    window.history.replaceState(null, '', '/?page=2');
    await renderApp('Customer 21');

    fireEvent.change(screen.getByLabelText('Customer'), { target: { value: 'Carla' } });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'pending' } });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2025-03-01' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2025-08-31' } });

    expect(window.location.search).toBe('?customer=Carla&status=pending&from=2025-03-01&to=2025-08-31');
    await waitFor(() =>
      expect(lastListParams()).toMatchObject({
        customer: 'Carla',
        status: 'pending',
        from: '2025-03-01',
        to: '2025-08-31',
        page: '1',
      }),
    );
    // Each bound limits the other so the range cannot be entered backwards.
    expect(screen.getByLabelText('From').getAttribute('max')).toBe('2025-08-31');
    expect(screen.getByLabelText('To').getAttribute('min')).toBe('2025-03-01');
  });

  it('restores the filters from a shared URL', async () => {
    window.history.replaceState(null, '', '/?customer=Carla&status=pending&from=2025-03-01&to=2025-08-31');
    await renderApp();
    expect(lastListParams()).toMatchObject({ customer: 'Carla', status: 'pending', from: '2025-03-01', to: '2025-08-31' });
    expect((screen.getByLabelText('Customer') as HTMLSelectElement).value).toBe('Carla');
    expect((screen.getByLabelText('Status') as HTMLSelectElement).value).toBe('pending');
    expect((screen.getByLabelText('From') as HTMLInputElement).value).toBe('2025-03-01');
    expect((screen.getByLabelText('To') as HTMLInputElement).value).toBe('2025-08-31');
  });

  it('lists the customers and statuses of the rows on the page, without another request', async () => {
    serverOrders = [
      { id: 1, customer: 'Bob', status: 'paid', total: 10, createdAt: '2025-01-01' },
      { id: 2, customer: 'Alice', status: 'pending', total: 20, createdAt: '2025-01-02' },
      { id: 3, customer: 'Bob', status: 'shipped', total: 30, createdAt: '2025-01-03' },
    ];
    await renderApp('Alice');
    expect(optionLabels('Customer')).toEqual(['All customers', 'Alice', 'Bob']);
    expect(optionLabels('Status')).toEqual(['All statuses', 'paid', 'pending', 'shipped']);
    const endpoints = new Set(fetchMock.mock.calls.map(([url]) => (url as string).split('?')[0]));
    expect(endpoints).toEqual(new Set(['/api/orders', '/api/orders/summary']));
  });

  it('keeps the chosen customer listed when no row on the page has it', async () => {
    window.history.replaceState(null, '', '/?customer=Zed');
    await renderApp();
    expect(optionLabels('Customer')).toEqual(['All customers', 'Customer 1', 'Customer 2', 'Customer 3', 'Zed']);
    expect((screen.getByLabelText('Customer') as HTMLSelectElement).value).toBe('Zed');
  });

  it('shows the total amount of all filtered orders, not just the page', async () => {
    serverOrders = makeOrders(45);
    await renderApp();
    // 10 + 20 + ... + 450
    expect(await screen.findByText(amountText(10350))).toBeTruthy();
  });

  it('asks for the total with the filters but not the sort or page', async () => {
    window.history.replaceState(null, '', '/?q=x&customer=Carla&status=pending&to=2025-08-31&sort=total&page=2');
    await renderApp('No orders found');
    await waitFor(() =>
      expect(summaryCalls().at(-1)).toBe('/api/orders/summary?q=x&customer=Carla&status=pending&to=2025-08-31'),
    );
  });

  it('takes a deleted order out of the total at once and puts it back on undo', async () => {
    await renderApp();
    await screen.findByText(amountText(60));
    fireEvent.click(screen.getAllByText('Delete')[0]);
    expect(screen.getByText(amountText(50))).toBeTruthy();
    fireEvent.click(screen.getByText('Undo'));
    expect(screen.getByText(amountText(60))).toBeTruthy();
  });

  it('refreshes the total after deleting selected rows', async () => {
    await renderApp();
    await screen.findByText(amountText(60));
    fireEvent.click(screen.getByLabelText('Select order 1'));
    fireEvent.click(screen.getByLabelText('Select order 3'));
    fireEvent.click(screen.getByText('Delete selected (2)'));
    expect(await screen.findByText(amountText(20))).toBeTruthy();
  });

  it('clears the search and every filter at once', async () => {
    window.history.replaceState(null, '', '/?q=x&customer=Carla&status=pending&from=2025-03-01&to=2025-08-31&sort=total');
    await renderApp();
    fireEvent.click(screen.getByText('Clear filters'));
    expect(window.location.search).toBe('?sort=total');
    expect((screen.getByLabelText('Search orders') as HTMLInputElement).value).toBe('');
    expect((screen.getByText('Clear filters') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('exportUrl', () => {
  it('has no query string for the default view', () => {
    expect(exportUrl()).toBe('/api/orders/export');
  });

  it('carries the filters', () => {
    expect(exportUrl({ customer: 'Carla', status: 'pending', from: '2025-03-01', to: '2025-08-31' })).toBe(
      '/api/orders/export?customer=Carla&status=pending&from=2025-03-01&to=2025-08-31',
    );
  });

  it('carries search, sort and page', () => {
    expect(exportUrl({ q: 'alice', sort: 'total', dir: 'desc' })).toBe('/api/orders/export?q=alice&sort=total&dir=desc');
    expect(exportUrl({ q: 'alice', page: 3, pageSize: 50 })).toBe('/api/orders/export?q=alice&page=3&limit=50');
  });
});

describe('URL view state', () => {
  it('falls back to defaults for missing or invalid values', () => {
    expect(parseView('?sort=banana&dir=up&page=-2&pageSize=7&status=lost&from=03/01/2025&to=soon')).toEqual(DEFAULT_VIEW);
  });

  it('round-trips and leaves defaults and unrelated params alone', () => {
    const view: View = {
      q: 'a b',
      customer: 'Carla',
      status: 'pending',
      from: '2025-03-01',
      to: '2025-08-31',
      sort: 'total',
      dir: 'desc',
      page: 3,
      pageSize: 50,
    };
    expect(parseView(serializeView(view))).toEqual(view);
    expect(serializeView({ ...DEFAULT_VIEW, q: 'a b' }, '?ref=mail')).toBe('?ref=mail&q=a+b');
  });
});
