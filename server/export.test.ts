import request from 'supertest';
import { createApp } from './app';

const api = () => request(createApp({ minLatencyMs: 0, maxLatencyMs: 0 }));

describe('GET /api/orders/export', () => {
  it('returns every order as CSV with a header row', async () => {
    const res = await api().get('/api/orders/export');
    expect(res.status).toBe(200);
    expect(res.type).toBe('text/csv');
    const lines = res.text.trim().split('\n');
    expect(lines[0]).toBe('id,customer,status,total,createdAt');
    expect(lines).toHaveLength(241);
  });

  it('respects search and sort, across all matching rows', async () => {
    const res = await api().get('/api/orders/export').query({ q: 'paid', sort: 'total', dir: 'desc' });
    const rows = res.text.trim().split('\n').slice(1).map((l) => l.split(','));
    expect(rows.length).toBeGreaterThan(20);
    expect(rows.every((r) => r[2] === 'paid')).toBe(true);
    const totals = rows.map((r) => Number(r[3]));
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
  });

  it('exports only the requested page, matching what the list endpoint returns', async () => {
    const app = api();
    const view = { q: 'paid', sort: 'total', dir: 'desc', page: 2, limit: 5 };
    const list = await app.get('/api/orders').query(view);
    const res = await app.get('/api/orders/export').query(view);
    const ids = res.text.trim().split('\n').slice(1).map((l) => Number(l.split(',')[0]));
    expect(ids).toEqual(list.body.items.map((o: { id: number }) => o.id));
    expect(ids).toHaveLength(5);
  });

  it('respects the customer, status and date filters', async () => {
    const res = await api()
      .get('/api/orders/export')
      .query({ customer: 'Carla', status: 'pending', from: '2025-03-01', to: '2025-08-31' });
    const rows = res.text.trim().split('\n').slice(1).map((l) => l.split(','));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r[1] === 'Carla' && r[2] === 'pending' && r[4] >= '2025-03-01' && r[4] <= '2025-08-31')).toBe(true);
  });

  it('rejects an unknown sort column and a bad page', async () => {
    expect((await api().get('/api/orders/export').query({ sort: 'banana' })).status).toBe(400);
    expect((await api().get('/api/orders/export').query({ page: '0' })).status).toBe(400);
  });
});
