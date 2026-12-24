import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { deleteOrder, downloadCsv, fetchOrders, type Order, type View } from './api';
import { OrdersTable } from './OrdersTable';
import {
  DEFAULT_DIR,
  DEFAULT_LIMIT,
  DEFAULT_SORT,
  formatTableUrl,
  ORDER_STATUSES,
  type OrderStatus,
  PAGE_SIZES,
  parseTableState,
  readCursorHistory,
  type SortDir,
  type SortField,
  type TableState,
} from './urlState';
import { useDeleteWithUndo } from './useDeleteWithUndo';

const SEARCH_DEBOUNCE_MS = 200;

export function App() {
  const queryClient = useQueryClient();
  const [state, setState] = useState<TableState>(() => parseTableState(window.location.search));
  const [cursorHistory, setCursorHistory] = useState<(string | null)[]>(() =>
    readCursorHistory(window.history.state),
  );
  const [searchInput, setSearchInput] = useState(state.q);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [deletingBulk, setDeletingBulk] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout>>();
  const stateRef = useRef(state);
  stateRef.current = state;

  const queryKey = useMemo(
    () =>
      [
        'orders',
        state.q,
        state.status,
        state.from,
        state.to,
        state.sort,
        state.dir,
        state.cursor,
        state.limit,
      ] as const,
    [state.q, state.status, state.from, state.to, state.sort, state.dir, state.cursor, state.limit],
  );

  const { data, error, isFetching, isPlaceholderData } = useQuery({
    queryKey,
    queryFn: ({ signal }) => fetchOrders(state, signal),
    placeholderData: keepPreviousData,
  });

  const { pendingOrder, remove, undo, flush } = useDeleteWithUndo(queryKey);

  const navigate = useCallback(
    (nextState: TableState, nextHistory: (string | null)[], mode: 'push' | 'replace' = 'push') => {
      flush();
      setSelected(new Set());
      setState(nextState);
      setCursorHistory(nextHistory);
      const nextUrl = formatTableUrl(nextState);
      if (mode === 'push') {
        window.history.pushState({ cursorHistory: nextHistory }, '', nextUrl);
      } else {
        window.history.replaceState({ cursorHistory: nextHistory }, '', nextUrl);
      }
    },
    [flush],
  );

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      clearTimeout(searchTimer.current);
      flush();
      const next = parseTableState(window.location.search);
      setSelected(new Set());
      setState(next);
      setCursorHistory(readCursorHistory(event.state));
      setSearchInput(next.q);
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      clearTimeout(searchTimer.current);
    };
  }, [flush]);

  const commitSearch = useCallback(
    (rawValue: string, mode: 'push' | 'replace' = 'replace') => {
      clearTimeout(searchTimer.current);
      const nextQ = rawValue.trim();
      const current = stateRef.current;
      if (current.q === nextQ && current.cursor === null) return;
      navigate({ ...current, q: nextQ, cursor: null }, [], mode);
    },
    [navigate],
  );

  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      commitSearch(value, 'replace');
    }, SEARCH_DEBOUNCE_MS);
  };

  const handleSearchSubmit = (event: FormEvent) => {
    event.preventDefault();
    commitSearch(searchInput, 'push');
  };

  const handleClearSearch = () => {
    setSearchInput('');
    commitSearch('', 'push');
  };

  const handleStatusChange = (nextStatus: OrderStatus | '') => {
    clearTimeout(searchTimer.current);
    const nextQ = searchInput.trim();
    navigate({ ...state, q: nextQ, status: nextStatus, cursor: null }, [], 'push');
  };

  const handleFromChange = (nextFrom: string) => {
    clearTimeout(searchTimer.current);
    const nextQ = searchInput.trim();
    navigate({ ...state, q: nextQ, from: nextFrom, cursor: null }, [], 'push');
  };

  const handleToChange = (nextTo: string) => {
    clearTimeout(searchTimer.current);
    const nextQ = searchInput.trim();
    navigate({ ...state, q: nextQ, to: nextTo, cursor: null }, [], 'push');
  };

  const handleClearFilters = () => {
    clearTimeout(searchTimer.current);
    setSearchInput('');
    navigate({ ...state, q: '', status: '', from: '', to: '', cursor: null }, [], 'push');
  };

  const handleApplyStatusSuggestion = (suggestedStatus: OrderStatus) => {
    clearTimeout(searchTimer.current);
    setSearchInput('');
    navigate({ ...state, q: '', status: suggestedStatus, cursor: null }, [], 'push');
  };

  const handleSort = (field: SortField) => {
    clearTimeout(searchTimer.current);
    const nextQ = searchInput.trim();
    const nextDir: SortDir = state.sort === field && state.dir === 'asc' ? 'desc' : 'asc';
    navigate({ ...state, q: nextQ, sort: field, dir: nextDir, cursor: null }, [], 'push');
  };

  const handleFirst = () => {
    if (state.cursor === null || isPlaceholderData) return;
    navigate({ ...state, cursor: null }, [], 'push');
  };

  const handlePrev = () => {
    if (cursorHistory.length === 0 || isPlaceholderData) return;
    const prevCursor = cursorHistory[cursorHistory.length - 1];
    navigate({ ...state, cursor: prevCursor }, cursorHistory.slice(0, -1), 'push');
  };

  const handleNext = () => {
    if (!data?.nextCursor || isPlaceholderData) return;
    navigate({ ...state, cursor: data.nextCursor }, [...cursorHistory, state.cursor], 'push');
  };

  const handleLimitChange = (nextLimit: number) => {
    clearTimeout(searchTimer.current);
    const nextQ = searchInput.trim();
    navigate({ ...state, q: nextQ, cursor: null, limit: nextLimit }, [], 'push');
  };

  const handleResetView = () => {
    clearTimeout(searchTimer.current);
    setSearchInput('');
    navigate(
      {
        q: '',
        status: '',
        from: '',
        to: '',
        sort: DEFAULT_SORT,
        dir: DEFAULT_DIR,
        cursor: null,
        limit: DEFAULT_LIMIT,
      },
      [],
      'push',
    );
  };

  if (error) {
    return (
      <main className="app">
        <h1>Orders</h1>
        <p role="alert">{error.message}</p>
        <button type="button" onClick={handleResetView}>
          Reset view
        </button>
      </main>
    );
  }

  const orders = data?.items ?? [];
  const total = data?.total ?? 0;
  const pageTotal = Math.round(orders.reduce((sum, o) => sum + o.total, 0) * 100) / 100;
  const totalPages = Math.max(1, Math.ceil(total / state.limit));
  const isKnownPage = state.cursor === null || cursorHistory[0] === null;
  const currentPage = cursorHistory.length + 1;

  const canGoFirst = state.cursor !== null && !isPlaceholderData;
  const canGoPrev = cursorHistory.length > 0 && !isPlaceholderData;
  const canGoNext = Boolean(data?.nextCursor) && !isPlaceholderData;
  const hasSecondaryFilters = Boolean(state.status || state.from || state.to);
  const hasAnyFilter = Boolean(state.q || hasSecondaryFilters);
  const isInvertedDateRange = Boolean(state.from && state.to && state.from > state.to);
  const normalizedQ = state.q.trim().toLowerCase();
  const statusSuggestion = (ORDER_STATUSES as readonly string[]).includes(normalizedQ)
    ? (normalizedQ as OrderStatus)
    : null;

  const pageSizeOptions = (PAGE_SIZES as readonly number[]).includes(state.limit)
    ? [...PAGE_SIZES]
    : [...PAGE_SIZES, state.limit].sort((a, b) => a - b);

  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const toggleAll = () =>
    setSelected((prev) => (orders.every((o) => prev.has(o.id)) ? new Set() : new Set(orders.map((o) => o.id))));

  const handleDelete = (order: Order) => {
    setSelected((prev) => {
      if (!prev.has(order.id)) return prev;
      const next = new Set(prev);
      next.delete(order.id);
      return next;
    });
    remove(order);
  };

  const deleteSelected = async () => {
    if (deletingBulk || selected.size === 0) return;
    setActionError(null);
    setDeletingBulk(true);
    try {
      await flush();
      await Promise.all([...selected].map(deleteOrder));
      setSelected(new Set());
      await queryClient.invalidateQueries({ queryKey: ['orders'] });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Bulk delete failed');
    } finally {
      setDeletingBulk(false);
    }
  };

  const handleExport = async () => {
    setActionError(null);
    setExporting(true);
    try {
      const view: View = {};
      if (state.q) view.q = state.q;
      if (state.status) view.status = state.status;
      if (state.from) view.from = state.from;
      if (state.to) view.to = state.to;
      if (state.sort !== DEFAULT_SORT || state.dir !== DEFAULT_DIR) {
        view.sort = state.sort;
        view.dir = state.dir;
      }
      await downloadCsv(view);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  return (
    <main className="app">
      <h1>Orders</h1>

      <div className="toolbar">
        <form role="search" className="search-form" onSubmit={handleSearchSubmit}>
          <input
            type="search"
            aria-label="Search orders"
            placeholder="Search customer or ID..."
            value={searchInput}
            onChange={(e) => handleSearchChange(e.target.value)}
          />
          {searchInput && (
            <button type="button" onClick={handleClearSearch}>
              Clear
            </button>
          )}
        </form>

        <div className="actions">
          <button type="button" disabled={exporting} onClick={handleExport}>
            Export CSV
          </button>
          <button
            type="button"
            disabled={selected.size === 0 || isPlaceholderData || deletingBulk}
            onClick={deleteSelected}
          >
            Delete selected ({selected.size})
          </button>
        </div>
      </div>

      <div className="filters">
        <label className="filter-field">
          Status{' '}
          <select
            aria-label="Status"
            value={state.status}
            onChange={(e) => handleStatusChange(e.target.value as OrderStatus | '')}
          >
            <option value="">All statuses</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s[0].toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
        </label>

        <label className="filter-field">
          From{' '}
          <input
            type="date"
            aria-label="From date"
            value={state.from}
            onChange={(e) => handleFromChange(e.target.value)}
          />
        </label>

        <label className="filter-field">
          To{' '}
          <input
            type="date"
            aria-label="To date"
            value={state.to}
            onChange={(e) => handleToChange(e.target.value)}
          />
        </label>

        {hasSecondaryFilters && (
          <button type="button" onClick={handleClearFilters}>
            Clear filters
          </button>
        )}
      </div>

      <div className="summary">
        <p>
          Showing {orders.length} of {total}
        </p>
        <p className="total-amount">Page total: {pageTotal.toFixed(2)}</p>
        {isFetching && <span className="loading-indicator">Loading…</span>}
      </div>

      {actionError && <p role="alert">{actionError}</p>}

      {pendingOrder && (
        <p role="status" className="undo-banner">
          Order {pendingOrder.id} deleted.{' '}
          <button type="button" onClick={undo}>
            Undo
          </button>
        </p>
      )}

      <OrdersTable
        orders={orders}
        selected={selected}
        onToggle={toggle}
        onToggleAll={toggleAll}
        onDelete={handleDelete}
        sort={state.sort}
        dir={state.dir}
        onSort={handleSort}
        busy={isPlaceholderData}
      />

      {data && !isFetching && orders.length === 0 && (
        <p className="empty-state">
          {state.cursor !== null && total > 0 ? (
            <>
              No orders on this page.{' '}
              <button type="button" onClick={handleFirst}>
                Go to first page
              </button>
            </>
          ) : isInvertedDateRange ? (
            'From date must be on or before To date.'
          ) : statusSuggestion ? (
            <>
              No orders match customer or ID "{state.q}".{' '}
              <button type="button" onClick={() => handleApplyStatusSuggestion(statusSuggestion)}>
                Filter by status: {statusSuggestion[0].toUpperCase() + statusSuggestion.slice(1)}
              </button>
            </>
          ) : hasAnyFilter ? (
            'No orders match the current filters.'
          ) : (
            'No orders found.'
          )}
        </p>
      )}

      <nav aria-label="Pagination" className="pagination">
        <div className="pagination-buttons">
          <button type="button" disabled={!canGoFirst} onClick={handleFirst}>
            First
          </button>
          <button type="button" disabled={!canGoPrev} onClick={handlePrev}>
            Previous
          </button>
          <span className="page-info">
            {isKnownPage ? `Page ${currentPage} of ${totalPages}` : `${totalPages} pages`}
          </span>
          <button type="button" disabled={!canGoNext} onClick={handleNext}>
            Next
          </button>
        </div>

        <label className="page-size">
          Rows per page{' '}
          <select
            aria-label="Rows per page"
            value={state.limit}
            onChange={(e) => handleLimitChange(Number(e.target.value))}
          >
            {pageSizeOptions.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
      </nav>
    </main>
  );
}
