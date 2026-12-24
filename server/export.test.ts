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

  it('respects status and sort, across all matching rows', async () => {
    const res = await api().get('/api/orders/export').query({ status: 'paid', sort: 'total', dir: 'desc' });
    const rows = res.text.trim().split('\n').slice(1).map((l) => l.split(','));
    expect(rows.length).toBeGreaterThan(20);
    expect(rows.every((r) => r[2] === 'paid')).toBe(true);
    const totals = rows.map((r) => Number(r[3]));
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
  });

  it('respects search, status, date range, and sort together', async () => {
    const res = await api()
      .get('/api/orders/export')
      .query({ q: 'carla', status: 'pending', from: '2025-01-01', to: '2025-07-01', sort: 'createdAt', dir: 'asc' });
    expect(res.status).toBe(200);
    const rows = res.text.trim().split('\n').slice(1).map((l) => l.split(','));
    expect(rows.length).toBeGreaterThan(0);
    expect(
      rows.every(
        (r) => r[1] === 'Carla' && r[2] === 'pending' && r[4] >= '2025-01-01' && r[4] <= '2025-07-01',
      ),
    ).toBe(true);
    const dates = rows.map((r) => r[4]);
    expect(dates).toEqual([...dates].sort());
  });

  it('rejects an unknown sort column, status, or date', async () => {
    const app = api();
    expect((await app.get('/api/orders/export').query({ sort: 'banana' })).status).toBe(400);
    expect((await app.get('/api/orders/export').query({ status: 'bogus' })).status).toBe(400);
    expect((await app.get('/api/orders/export').query({ from: '2025-02-30' })).status).toBe(400);
  });
});
