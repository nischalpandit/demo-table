export type SortField = 'id' | 'customer' | 'status' | 'total' | 'createdAt';
export type SortDir = 'asc' | 'desc';
export type OrderStatus = 'pending' | 'paid' | 'shipped' | 'cancelled';

export const SORT_FIELDS: readonly SortField[] = ['id', 'customer', 'status', 'total', 'createdAt'];
export const ORDER_STATUSES: readonly OrderStatus[] = ['pending', 'paid', 'shipped', 'cancelled'];
export const PAGE_SIZES = [20, 50, 100] as const;
export const DEFAULT_SORT: SortField = 'id';
export const DEFAULT_DIR: SortDir = 'asc';
export const DEFAULT_LIMIT = 20;

export type TableState = {
  q: string;
  status: OrderStatus | '';
  from: string;
  to: string;
  sort: SortField;
  dir: SortDir;
  cursor: string | null;
  limit: number;
};

const isSortField = (value: string | null): value is SortField =>
  value !== null && (SORT_FIELDS as readonly string[]).includes(value);

const isOrderStatus = (value: string | null): value is OrderStatus =>
  value !== null && (ORDER_STATUSES as readonly string[]).includes(value);

const isValidDate = (value: string | null): value is string => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

export function parseTableState(search: string): TableState {
  const params = new URLSearchParams(search);
  const q = (params.get('q') ?? '').trim();
  const rawStatus = params.get('status')?.trim().toLowerCase() ?? null;
  const status: OrderStatus | '' = isOrderStatus(rawStatus) ? rawStatus : '';
  const rawFrom = params.get('from')?.trim() ?? null;
  const from = isValidDate(rawFrom) ? rawFrom : '';
  const rawTo = params.get('to')?.trim() ?? null;
  const to = isValidDate(rawTo) ? rawTo : '';
  const rawSort = params.get('sort');
  const sort: SortField = isSortField(rawSort) ? rawSort : DEFAULT_SORT;
  const dir: SortDir = params.get('dir') === 'desc' ? 'desc' : DEFAULT_DIR;
  const rawCursor = params.get('cursor');
  const cursor = rawCursor && rawCursor.length > 0 ? rawCursor : null;
  const rawLimit = Number(params.get('limit'));
  const limit =
    Number.isInteger(rawLimit) && rawLimit >= 1 && rawLimit <= 100 ? rawLimit : DEFAULT_LIMIT;

  return { q, status, from, to, sort, dir, cursor, limit };
}

export function buildSearchParams(state: TableState): URLSearchParams {
  const params = new URLSearchParams();
  const q = state.q.trim();
  if (q) params.set('q', q);
  if (state.status) params.set('status', state.status);
  if (state.from) params.set('from', state.from);
  if (state.to) params.set('to', state.to);
  if (state.sort !== DEFAULT_SORT || state.dir !== DEFAULT_DIR) {
    params.set('sort', state.sort);
    params.set('dir', state.dir);
  }
  if (state.cursor) params.set('cursor', state.cursor);
  if (state.limit !== DEFAULT_LIMIT) params.set('limit', String(state.limit));
  return params;
}

export function formatTableUrl(
  state: TableState,
  location: Pick<Location, 'pathname' | 'hash'> = window.location,
): string {
  const query = buildSearchParams(state).toString();
  return `${location.pathname}${query ? `?${query}` : ''}${location.hash}`;
}

export function readCursorHistory(historyState: unknown): (string | null)[] {
  if (
    historyState &&
    typeof historyState === 'object' &&
    'cursorHistory' in historyState &&
    Array.isArray((historyState as { cursorHistory?: unknown }).cursorHistory)
  ) {
    return (historyState as { cursorHistory: unknown[] }).cursorHistory.map((c) =>
      typeof c === 'string' && c.length > 0 ? c : null,
    );
  }
  return [];
}
