import request from 'supertest';
import { createApp } from './app';
import { makeOrders } from './data';

const api = () => request(createApp({ minLatencyMs: 0, maxLatencyMs: 0 }));

describe('GET /api/orders', () => {
  it('returns the first page with a cursor', async () => {
    const res = await api().get('/api/orders');
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(20);
    expect(res.body.total).toBe(240);
    expect(res.body.nextCursor).toBeTruthy();
  });

  it('follows the cursor to the next page', async () => {
    const app = api();
    const first = await app.get('/api/orders');
    const second = await app.get('/api/orders').query({ cursor: first.body.nextCursor });
    expect(second.body.items[0].id).toBe(21);
  });

  it('filters by search text', async () => {
    const res = await api().get('/api/orders').query({ q: 'alice', limit: 100 });
    expect(res.body.items.length).toBeGreaterThan(0);
    expect(res.body.items.every((o: { customer: string }) => o.customer === 'Alice')).toBe(true);
  });

  it('sorts descending by total', async () => {
    const res = await api().get('/api/orders').query({ sort: 'total', dir: 'desc' });
    const totals = res.body.items.map((o: { total: number }) => o.total);
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
  });

  it('returns a page addressed by number', async () => {
    const res = await api().get('/api/orders').query({ page: 3, limit: 50 });
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(50);
    expect(res.body.items[0].id).toBe(101);
    expect(res.body.total).toBe(240);
  });

  it('applies search and sort before paging', async () => {
    const app = api();
    const all = await app.get('/api/orders').query({ sort: 'total', dir: 'desc', limit: 100 });
    const second = await app.get('/api/orders').query({ sort: 'total', dir: 'desc', limit: 10, page: 2 });
    expect(second.body.items).toEqual(all.body.items.slice(10, 20));
  });

  it('rejects a bad page number', async () => {
    const app = api();
    for (const page of ['0', '-1', '1.5', 'two']) {
      expect((await app.get('/api/orders').query({ page })).status).toBe(400);
    }
  });

  it('filters by customer, status and an inclusive date range together', async () => {
    const expected = makeOrders()
      .filter((o) => o.customer === 'Carla' && o.status === 'pending' && o.createdAt >= '2025-03-01' && o.createdAt <= '2025-08-31')
      .map((o) => o.id);
    expect(expected.length).toBeGreaterThan(1);

    const res = await api()
      .get('/api/orders')
      .query({ customer: 'carla', status: 'pending', from: '2025-03-01', to: '2025-08-31', limit: 100 });
    expect(res.body.items.map((o: { id: number }) => o.id)).toEqual(expected);
    expect(res.body.total).toBe(expected.length);
  });

  it('includes orders made on the from and to dates', async () => {
    const day = makeOrders()[0].createdAt;
    const res = await api().get('/api/orders').query({ from: day, to: day, limit: 100 });
    expect(res.body.items.length).toBeGreaterThan(0);
    expect(res.body.items.every((o: { createdAt: string }) => o.createdAt === day)).toBe(true);
  });

  it('matches the customer by whole name only', async () => {
    const res = await api().get('/api/orders').query({ customer: 'car' });
    expect(res.body.total).toBe(0);
  });

  it('rejects an unknown status and a malformed date', async () => {
    const app = api();
    expect((await app.get('/api/orders').query({ status: 'lost' })).status).toBe(400);
    expect((await app.get('/api/orders').query({ from: '01/03/2025' })).status).toBe(400);
    expect((await app.get('/api/orders').query({ to: 'yesterday' })).status).toBe(400);
  });

  it('rejects an unknown sort column and a bad cursor', async () => {
    const app = api();
    expect((await app.get('/api/orders').query({ sort: 'banana' })).status).toBe(400);
    expect((await app.get('/api/orders').query({ cursor: '%%%' })).status).toBe(400);
  });

  it('deletes an order', async () => {
    const app = api();
    expect((await app.delete('/api/orders/1')).status).toBe(204);
    expect((await app.delete('/api/orders/1')).status).toBe(404);
  });
});

describe('GET /api/orders/facets', () => {
  const facets = (query: Record<string, string> = {}) => api().get('/api/orders/facets').query(query);
  const values = (list: { value: string }[]) => list.map((f) => f.value);

  it('lists every customer and status with counts when nothing is filtered', async () => {
    const res = await facets();
    expect(values(res.body.customers)).toEqual(['Alice', 'Bob', 'Carla', 'Dmitri', 'Eve', 'Farid', 'Grace', 'Hiro', 'Ines', 'Jon']);
    expect(values(res.body.statuses)).toEqual(['cancelled', 'paid', 'pending', 'shipped']);
    const sum = (list: { count: number }[]) => list.reduce((n, f) => n + f.count, 0);
    expect(sum(res.body.customers)).toBe(240);
    expect(sum(res.body.statuses)).toBe(240);
  });

  it('offers only the customers the search matches', async () => {
    const res = await facets({ q: 'carla' });
    const carla = makeOrders().filter((o) => o.customer === 'Carla').length;
    expect(res.body.customers).toEqual([{ value: 'Carla', count: carla }]);
  });

  it('narrows each facet by the other filters but not by its own', async () => {
    const res = await facets({ customer: 'Carla', status: 'pending' });
    const orders = makeOrders();
    expect(res.body.customers.length).toBeGreaterThan(1);
    expect(res.body.customers.find((f: { value: string }) => f.value === 'Bob').count).toBe(
      orders.filter((o) => o.customer === 'Bob' && o.status === 'pending').length,
    );
    expect(res.body.statuses.find((f: { value: string }) => f.value === 'paid').count).toBe(
      orders.filter((o) => o.customer === 'Carla' && o.status === 'paid').length,
    );
  });

  it('counts only orders inside the date range', async () => {
    const res = await facets({ from: '2025-03-01', to: '2025-03-31' });
    const inMarch = makeOrders().filter((o) => o.createdAt.startsWith('2025-03')).length;
    expect(res.body.statuses.reduce((n: number, f: { count: number }) => n + f.count, 0)).toBe(inMarch);
  });

  it('rejects a bad status or date', async () => {
    expect((await facets({ status: 'lost' })).status).toBe(400);
    expect((await facets({ from: 'soon' })).status).toBe(400);
  });
});

describe('GET /api/orders/summary', () => {
  const summary = (query: Record<string, string> = {}) => api().get('/api/orders/summary').query(query);
  const cents = (totals: number[]) => totals.reduce((sum, t) => sum + Math.round(t * 100), 0) / 100;

  it('adds up every order when nothing is filtered', async () => {
    const res = await summary();
    expect(res.body).toEqual({ count: 240, amount: cents(makeOrders().map((o) => o.total)) });
  });

  it('adds up only the filtered orders, ignoring sort and paging', async () => {
    const expected = makeOrders().filter(
      (o) => o.customer === 'Carla' && o.status === 'pending' && o.createdAt >= '2025-03-01' && o.createdAt <= '2025-08-31',
    );
    const res = await summary({
      customer: 'Carla',
      status: 'pending',
      from: '2025-03-01',
      to: '2025-08-31',
      sort: 'total',
      page: '2',
      limit: '1',
    });
    expect(res.body).toEqual({ count: expected.length, amount: cents(expected.map((o) => o.total)) });
  });

  it('applies the search', async () => {
    const res = await summary({ q: 'carla' });
    expect(res.body.count).toBe(makeOrders().filter((o) => o.customer === 'Carla').length);
  });

  it('returns an amount with at most two decimals', async () => {
    const res = await summary();
    expect(Math.round(res.body.amount * 100) / 100).toBe(res.body.amount);
  });

  it('is zero when nothing matches', async () => {
    expect((await summary({ customer: 'Nobody' })).body).toEqual({ count: 0, amount: 0 });
  });

  it('rejects a bad status or date', async () => {
    expect((await summary({ status: 'lost' })).status).toBe(400);
    expect((await summary({ to: 'soon' })).status).toBe(400);
  });
});
