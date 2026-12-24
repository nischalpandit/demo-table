import express from 'express';
import { makeOrders, statuses, type Order } from './data';

type Options = { minLatencyMs?: number; maxLatencyMs?: number };

const SORTABLE: (keyof Order)[] = ['id', 'customer', 'status', 'total', 'createdAt'];
const CSV_COLUMNS: (keyof Order)[] = ['id', 'customer', 'status', 'total', 'createdAt'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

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

  // Filters: `q` free text; `customer` exact name (any case); `status`; `from`/`to` inclusive YYYY-MM-DD dates.
  type Filters = { q: string; customer: string; status: string; from: string; to: string };

  const parseFilters = (query: express.Request['query']): Filters | { error: string } => {
    const filters = {
      q: String(query.q ?? '').trim().toLowerCase(),
      customer: String(query.customer ?? '').trim().toLowerCase(),
      status: String(query.status ?? ''),
      from: String(query.from ?? ''),
      to: String(query.to ?? ''),
    };
    if (filters.status && !statuses.includes(filters.status as Order['status'])) return { error: 'bad status' };
    if ([filters.from, filters.to].some((d) => d && !DATE.test(d))) return { error: 'bad date' };
    return filters;
  };

  // `ignore` leaves one filter out, which is how each facet lists the alternatives to its own selection.
  const matching = ({ q, customer, status, from, to }: Filters, ignore?: 'customer' | 'status') =>
    orders.filter(
      (o) =>
        (!q || o.customer.toLowerCase().includes(q) || o.status.includes(q) || String(o.id) === q) &&
        (ignore === 'customer' || !customer || o.customer.toLowerCase() === customer) &&
        (ignore === 'status' || !status || o.status === status) &&
        (!from || o.createdAt >= from) &&
        (!to || o.createdAt <= to),
    );

  const select = (query: express.Request['query']): { rows: Order[] } | { error: string } => {
    const sort = String(query.sort ?? 'id') as keyof Order;
    const dir = query.dir === 'desc' ? -1 : 1;
    if (!SORTABLE.includes(sort)) return { error: 'bad sort' };
    const filters = parseFilters(query);
    if ('error' in filters) return filters;
    const rows = matching(filters);
    return { rows: rows.sort((a, b) => (a[sort] < b[sort] ? -dir : a[sort] > b[sort] ? dir : 0)) };
  };

  const countBy = (rows: Order[], key: 'customer' | 'status') => {
    const counts = new Map<string, number>();
    for (const o of rows) counts.set(o[key], (counts.get(o[key]) ?? 0) + 1);
    return [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([value, count]) => ({ value, count }));
  };

  const parseLimit = (query: express.Request['query']) =>
    Math.max(1, Math.min(Math.floor(Number(query.limit ?? 20)) || 20, 100));

  // `page` (1-based) lets clients address a page directly, e.g. from a shared URL.
  // Returns undefined when absent and null when invalid.
  const parsePage = (query: express.Request['query']): number | undefined | null => {
    if (query.page === undefined || query.page === '') return undefined;
    const page = Number(query.page);
    return Number.isInteger(page) && page >= 1 ? page : null;
  };

  app.get('/api/orders', (req, res) => {
    const limit = parseLimit(req.query);
    const selection = select(req.query);
    if ('error' in selection) return res.status(400).json(selection);
    const { rows } = selection;

    const page = parsePage(req.query);
    if (page === null) return res.status(400).json({ error: 'bad page' });

    let offset = page ? (page - 1) * limit : 0;
    if (!page && typeof req.query.cursor === 'string' && req.query.cursor) {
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

  // Without `page` this exports every matching row; with `page` (and `limit`) only that page.
  app.get('/api/orders/export', (req, res) => {
    const selection = select(req.query);
    if ('error' in selection) return res.status(400).json(selection);
    let { rows } = selection;

    const page = parsePage(req.query);
    if (page === null) return res.status(400).json({ error: 'bad page' });
    if (page) {
      const limit = parseLimit(req.query);
      rows = rows.slice((page - 1) * limit, page * limit);
    }
    const lines = [CSV_COLUMNS.join(','), ...rows.map((o) => CSV_COLUMNS.map((c) => csvCell(o[c])).join(','))];
    res.type('text/csv').send(lines.join('\n') + '\n');
  });

  // The values each filter can still take, with how many orders each would show.
  // Every facet applies all the other filters (search included) but not its own, so its list holds
  // only choices that lead to results, plus the alternatives to the current selection.
  app.get('/api/orders/facets', (req, res) => {
    const filters = parseFilters(req.query);
    if ('error' in filters) return res.status(400).json(filters);
    res.json({
      customers: countBy(matching(filters, 'customer'), 'customer'),
      statuses: countBy(matching(filters, 'status'), 'status'),
    });
  });

  // How many orders match the filters (sort and paging do not apply) and what they add up to.
  app.get('/api/orders/summary', (req, res) => {
    const filters = parseFilters(req.query);
    if ('error' in filters) return res.status(400).json(filters);
    const rows = matching(filters);
    // Add up whole cents so the float sum does not drift away from two decimals.
    const cents = rows.reduce((sum, o) => sum + Math.round(o.total * 100), 0);
    res.json({ count: rows.length, amount: cents / 100 });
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
