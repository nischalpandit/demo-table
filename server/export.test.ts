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

  it('rejects an unknown sort column', async () => {
    expect((await api().get('/api/orders/export').query({ sort: 'banana' })).status).toBe(400);
  });
});
