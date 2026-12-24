import express from 'express';
import { makeOrders, type Order } from './data';

type Options = { minLatencyMs?: number; maxLatencyMs?: number };

const SORTABLE: (keyof Order)[] = ['id', 'customer', 'status', 'total', 'createdAt'];
const STATUSES: Order['status'][] = ['pending', 'paid', 'shipped', 'cancelled'];
const CSV_COLUMNS: (keyof Order)[] = ['id', 'customer', 'status', 'total', 'createdAt'];

const isValidDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

const csvCell = (value: unknown) => {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function createApp({ minLatencyMs = 50, maxLatencyMs = 1500 }: Options = {}) {
  const app = express();
  app.use(express.json());
  let orders = makeOrders();
  let nextId = orders.length + 1;

  app.use((_req, _res, next) => {
    const delay = minLatencyMs + Math.random() * (maxLatencyMs - minLatencyMs);
    setTimeout(next, delay);
  });

  // The cursor is opaque to clients: it encodes the position after the last row of the previous page.
  const encode = (offset: number) => Buffer.from(JSON.stringify({ offset })).toString('base64url');
  const decode = (cursor: string) => JSON.parse(Buffer.from(cursor, 'base64url').toString()).offset as number;

  const select = (query: express.Request['query']): { rows: Order[] } | { error: string } => {
    const q = String(query.q ?? '').trim().toLowerCase();
    const status = String(query.status ?? '').trim().toLowerCase();
    const from = String(query.from ?? '').trim();
    const to = String(query.to ?? '').trim();
    const sort = String(query.sort ?? 'id') as keyof Order;
    const dir = query.dir === 'desc' ? -1 : 1;

    if (!SORTABLE.includes(sort)) return { error: 'bad sort' };
    if (status && !(STATUSES as readonly string[]).includes(status)) return { error: 'bad status' };
    if (from && !isValidDate(from)) return { error: 'bad date' };
    if (to && !isValidDate(to)) return { error: 'bad date' };

    const rows = orders.filter((o) => {
      if (q && !o.customer.toLowerCase().includes(q) && String(o.id) !== q) return false;
      if (status && o.status !== status) return false;
      if (from && o.createdAt < from) return false;
      if (to && o.createdAt > to) return false;
      return true;
    });
    return { rows: [...rows].sort((a, b) => (a[sort] < b[sort] ? -dir : a[sort] > b[sort] ? dir : 0)) };
  };

  app.get('/api/orders', (req, res) => {
    const limit = Math.min(Number(req.query.limit ?? 20) || 20, 100);
    const result = select(req.query);
    if ('error' in result) return res.status(400).json({ error: result.error });
    const { rows } = result;

    let offset = 0;
    if (typeof req.query.cursor === 'string' && req.query.cursor) {
      try {
        offset = decode(req.query.cursor);
      } catch {
        return res.status(400).json({ error: 'bad cursor' });
      }
    }
    const items = rows.slice(offset, offset + limit);
    const end = offset + items.length;
    res.json({ items, total: rows.length, nextCursor: end < rows.length ? encode(end) : null });
  });

  app.get('/api/orders/export', (req, res) => {
    const result = select(req.query);
    if ('error' in result) return res.status(400).json({ error: result.error });
    const { rows } = result;
    const lines = [CSV_COLUMNS.join(','), ...rows.map((o) => CSV_COLUMNS.map((c) => csvCell(o[c])).join(','))];
    res.type('text/csv').send(lines.join('\n') + '\n');
  });

  app.post('/api/orders', (req, res) => {
    const order: Order = { id: nextId++, createdAt: new Date().toISOString().slice(0, 10), ...req.body };
    orders.push(order);
    res.status(201).json(order);
  });

  app.delete('/api/orders/:id', (req, res) => {
    const id = Number(req.params.id);
    const before = orders.length;
    orders = orders.filter((o) => o.id !== id);
    res.status(before === orders.length ? 404 : 204).end();
  });

  return app;
}
