import request from 'supertest';
import { createApp } from './app';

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

  it('filters by search text (customer or ID) without overlapping status', async () => {
    const res = await api().get('/api/orders').query({ q: 'alice', limit: 100 });
    expect(res.body.items.length).toBeGreaterThan(0);
    expect(res.body.items.every((o: { customer: string }) => o.customer === 'Alice')).toBe(true);

    const statusWord = await api().get('/api/orders').query({ q: 'pending', limit: 100 });
    expect(statusWord.body.items).toHaveLength(0);
    expect(statusWord.body.total).toBe(0);
  });

  it('sorts descending by total', async () => {
    const res = await api().get('/api/orders').query({ sort: 'total', dir: 'desc' });
    const totals = res.body.items.map((o: { total: number }) => o.total);
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
  });

  it('rejects an unknown sort column and a bad cursor', async () => {
    const app = api();
    expect((await app.get('/api/orders').query({ sort: 'banana' })).status).toBe(400);
    expect((await app.get('/api/orders').query({ cursor: '%%%' })).status).toBe(400);
  });

  it('filters by customer search, status, and inclusive date range together', async () => {
    const res = await api()
      .get('/api/orders')
      .query({ q: 'carla', status: 'pending', from: '2025-01-01', to: '2025-12-31', limit: 100 });
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    expect(
      res.body.items.every(
        (o: { customer: string; status: string; createdAt: string }) =>
          o.customer === 'Carla' &&
          o.status === 'pending' &&
          o.createdAt >= '2025-01-01' &&
          o.createdAt <= '2025-12-31',
      ),
    ).toBe(true);

    // Narrow to the exact date of the first matching order to verify inclusive bounds
    const targetDate = res.body.items[0].createdAt;
    const exact = await api()
      .get('/api/orders')
      .query({ q: 'carla', status: 'pending', from: targetDate, to: targetDate, limit: 100 });
    expect(exact.status).toBe(200);
    expect(exact.body.items.length).toBeGreaterThan(0);
    expect(exact.body.items.every((o: { createdAt: string }) => o.createdAt === targetDate)).toBe(true);
  });

  it('rejects an unknown status or malformed date', async () => {
    const app = api();
    expect((await app.get('/api/orders').query({ status: 'unknown' })).status).toBe(400);
    expect((await app.get('/api/orders').query({ from: '2025-13-45' })).status).toBe(400);
    expect((await app.get('/api/orders').query({ to: 'not-a-date' })).status).toBe(400);
  });

  it('deletes an order', async () => {
    const app = api();
    expect((await app.delete('/api/orders/1')).status).toBe(204);
    expect((await app.delete('/api/orders/1')).status).toBe(404);
  });

  it('keeps the existing GET /api/orders response shape unchanged', async () => {
    const res = await api().get('/api/orders');
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['items', 'nextCursor', 'total']);
  });
});
