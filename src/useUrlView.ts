import { useCallback, useEffect, useState } from 'react';
import { STATUSES, type Order } from './api';

export type SortKey = keyof Order;
export type SortDir = 'asc' | 'desc';

export type View = {
  q: string;
  customer: string;
  status: Order['status'] | '';
  /** Inclusive YYYY-MM-DD bounds on the order date; empty means open-ended. */
  from: string;
  to: string;
  sort: SortKey;
  dir: SortDir;
  page: number;
  pageSize: number;
};

export const SORT_KEYS: SortKey[] = ['id', 'customer', 'status', 'total', 'createdAt'];
export const PAGE_SIZES = [20, 50, 100];
export const DEFAULT_VIEW: View = {
  q: '',
  customer: '',
  status: '',
  from: '',
  to: '',
  sort: 'id',
  dir: 'asc',
  page: 1,
  pageSize: 20,
};

const KEYS = ['q', 'customer', 'status', 'from', 'to', 'sort', 'dir', 'page', 'pageSize'] as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const date = (value: string | null) => (value && DATE.test(value) ? value : '');

/** Reads a view from a query string. Anything missing or invalid falls back to the default. */
export function parseView(search: string): View {
  const params = new URLSearchParams(search);
  const sort = params.get('sort') as SortKey;
  const status = params.get('status') as Order['status'];
  const dir = params.get('dir');
  const page = Number(params.get('page'));
  const pageSize = Number(params.get('pageSize'));
  return {
    q: params.get('q') ?? DEFAULT_VIEW.q,
    customer: params.get('customer') ?? DEFAULT_VIEW.customer,
    status: STATUSES.includes(status) ? status : DEFAULT_VIEW.status,
    from: date(params.get('from')),
    to: date(params.get('to')),
    sort: SORT_KEYS.includes(sort) ? sort : DEFAULT_VIEW.sort,
    dir: dir === 'asc' || dir === 'desc' ? dir : DEFAULT_VIEW.dir,
    page: Number.isInteger(page) && page >= 1 ? page : DEFAULT_VIEW.page,
    pageSize: PAGE_SIZES.includes(pageSize) ? pageSize : DEFAULT_VIEW.pageSize,
  };
}

/** Writes a view into a query string, leaving defaults out so the plain URL stays clean. Unrelated params are kept. */
export function serializeView(view: View, search = ''): string {
  const params = new URLSearchParams(search);
  for (const key of KEYS) {
    if (view[key] === DEFAULT_VIEW[key]) params.delete(key);
    else params.set(key, String(view[key]));
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

/**
 * The table view (search, sort, page) lives in the URL so it can be shared and survives reloads.
 * Changes push a history entry by default so Back/Forward step through them; pass `replace` to avoid that.
 */
export function useUrlView() {
  const [view, setViewState] = useState(() => parseView(window.location.search));

  useEffect(() => {
    const onPopState = () => setViewState(parseView(window.location.search));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const setView = useCallback((patch: Partial<View>, { replace = false } = {}) => {
    const { pathname, search, hash } = window.location;
    const next = { ...parseView(search), ...patch };
    const url = pathname + serializeView(next, search) + hash;
    if (url !== pathname + search + hash) {
      window.history[replace ? 'replaceState' : 'pushState'](null, '', url);
    }
    setViewState(next);
  }, []);

  return { view, setView };
}
