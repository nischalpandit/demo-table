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
