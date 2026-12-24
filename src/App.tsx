import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { deleteOrder, downloadCsv, fetchOrders, fetchSummary, type Order } from './api';
import { OrdersTable } from './OrdersTable';
import { useDeleteWithUndo } from './useDeleteWithUndo';
import { PAGE_SIZES, useUrlView, type SortKey, type View } from './useUrlView';

const SEARCH_DEBOUNCE_MS = 300;

const formatAmount = (amount: number) =>
  amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const cents = (amount: number) => Math.round(amount * 100);

/** `undoMs` is how long a deleted row can be restored before the delete is sent. */
export function App({ undoMs = 5000 }: { undoMs?: number }) {
  const queryClient = useQueryClient();
  const { view, setView } = useUrlView();
  const { data, error, isPlaceholderData } = useQuery({
    queryKey: ['orders', view],
    queryFn: () => fetchOrders(view),
    // Keep showing the current page while the next one loads instead of flashing an empty table.
    placeholderData: keepPreviousData,
  });
  const filters = useMemo(
    () => ({ q: view.q, customer: view.customer, status: view.status, from: view.from, to: view.to }),
    [view.q, view.customer, view.status, view.from, view.to],
  );
  const { data: summary } = useQuery({
    queryKey: ['orders', 'summary', filters],
    queryFn: () => fetchSummary(filters),
    placeholderData: keepPreviousData,
  });
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { pendingOrder, hidden, remove, undo } = useDeleteWithUndo({ delayMs: undoMs, onError: setDeleteError });
  const [search, setSearch] = useState(view.q);

  // Selection only covers the rows on screen, so drop it (and any old delete error) whenever the view changes.
  useEffect(() => {
    setSelected(new Set());
    setDeleteError(null);
  }, [view]);

  // Follow the URL when it changes from outside the box (Back/Forward).
  useEffect(() => setSearch(view.q), [view.q]);

  // Write the search to the URL once typing pauses. Replace, so every keystroke is not a history entry.
  useEffect(() => {
    if (search === view.q) return;
    const timer = setTimeout(() => setView({ q: search, page: 1 }, { replace: true }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search, view.q, setView]);

  // Orders being deleted stay out of the rows and the counts until their delete has gone through.
  const rows = data?.items ?? [];
  const hiddenRows = rows.filter((o) => hidden.has(o.id));
  const orders = hiddenRows.length ? rows.filter((o) => !hidden.has(o.id)) : rows;
  const total = (data?.total ?? 0) - hiddenRows.length;
  const amount = summary && (cents(summary.amount) - hiddenRows.reduce((sum, o) => sum + cents(o.total), 0)) / 100;
  const pageCount = Math.max(1, Math.ceil(total / view.pageSize));

  // A shared link or a delete can leave us past the last page; move to the last real one.
  // Wait while an undo is possible so undoing does not land on a different page.
  useEffect(() => {
    if (data && !isPlaceholderData && !pendingOrder && view.page > pageCount) {
      setView({ page: pageCount }, { replace: true });
    }
  }, [data, isPlaceholderData, pendingOrder, view.page, pageCount, setView]);

  const first = (view.page - 1) * view.pageSize + 1;

  const goTo = (page: number) => setView({ page });

  const filter = (patch: Partial<View>) => setView({ ...patch, page: 1 });
  const filtered = search || view.q || view.customer || view.status || view.from || view.to;
  const clearFilters = () => {
    setSearch('');
    filter({ q: '', customer: '', status: '', from: '', to: '' });
  };
  // The lists come from the rows on this page, so no extra request is needed. The current choice is
  // always listed, even when no row on the page has it, so the select can show it.
  const options = (values: string[], selected: string) =>
    [...new Set(selected ? [selected, ...values] : values)].sort();
  const customerOptions = options(orders.map((o) => o.customer), view.customer);
  const statusOptions = options(orders.map((o) => o.status), view.status);

  const sortBy = (column: SortKey) =>
    setView({ sort: column, dir: column === view.sort && view.dir === 'asc' ? 'desc' : 'asc', page: 1 });

  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const toggleAll = () =>
    setSelected((prev) => (orders.every((o) => prev.has(o.id)) ? new Set() : new Set(orders.map((o) => o.id))));

  const deleteRow = (order: Order) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.delete(order.id);
      return next;
    });
    remove(order);
  };

  // Reload whatever happens: some deletes may have gone through even if others failed.
  const deleteSelected = async () => {
    const ids = [...selected];
    setSelected(new Set());
    setDeleteError(null);
    const results = await Promise.allSettled(ids.map(deleteOrder));
    const failed = ids.filter((_, i) => results[i].status === 'rejected');
    if (failed.length) setDeleteError(`Could not delete order${failed.length > 1 ? 's' : ''} ${failed.join(', ')}`);
    await queryClient.invalidateQueries({ queryKey: ['orders'] });
  };

  return (
    <main>
      <h1>Orders</h1>
      <input
        type="search"
        aria-label="Search orders"
        placeholder="Search by customer, status or ID"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <fieldset>
        <legend>Filters</legend>
        <label>
          Customer{' '}
          <select value={view.customer} onChange={(e) => filter({ customer: e.target.value })}>
            <option value="">All customers</option>
            {customerOptions.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>{' '}
        <label>
          Status{' '}
          <select value={view.status} onChange={(e) => filter({ status: e.target.value as View['status'] })}>
            <option value="">All statuses</option>
            {statusOptions.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>{' '}
        <label>
          From{' '}
          <input type="date" value={view.from} max={view.to || undefined} onChange={(e) => filter({ from: e.target.value })} />
        </label>{' '}
        <label>
          To{' '}
          <input type="date" value={view.to} min={view.from || undefined} onChange={(e) => filter({ to: e.target.value })} />
        </label>{' '}
        <button disabled={!filtered} onClick={clearFilters}>
          Clear filters
        </button>
      </fieldset>
      <p>
        {!data
          ? 'Loading…'
          : orders.length === 0
            ? 'No orders found'
            : `Showing ${first}–${first + orders.length - 1} of ${total}`}
      </p>
      <p>Total amount: {amount === undefined ? '…' : formatAmount(amount)}</p>
      <button onClick={() => downloadCsv(view)}>Export page (CSV)</button>
      <button disabled={selected.size === 0} onClick={deleteSelected}>
        Delete selected ({selected.size})
      </button>
      {error && <p role="alert">{error.message}</p>}
      {deleteError && <p role="alert">{deleteError}</p>}
      {pendingOrder && (
        <p role="status">
          Order {pendingOrder.id} deleted. <button onClick={undo}>Undo</button>
        </p>
      )}
      <div style={{ opacity: isPlaceholderData ? 0.5 : 1 }} aria-busy={isPlaceholderData}>
        <OrdersTable
          orders={orders}
          selected={selected}
          sort={view.sort}
          dir={view.dir}
          onSort={sortBy}
          onToggle={toggle}
          onToggleAll={toggleAll}
          onDelete={deleteRow}
        />
      </div>
      <nav aria-label="Pagination">
        <button disabled={view.page <= 1} onClick={() => goTo(1)}>
          First
        </button>
        <button disabled={view.page <= 1} onClick={() => goTo(view.page - 1)}>
          Previous
        </button>
        <span>
          Page {view.page} of {pageCount}
        </span>
        <button disabled={view.page >= pageCount} onClick={() => goTo(view.page + 1)}>
          Next
        </button>
        <button disabled={view.page >= pageCount} onClick={() => goTo(pageCount)}>
          Last
        </button>
        <label>
          Rows per page{' '}
          <select value={view.pageSize} onChange={(e) => setView({ pageSize: Number(e.target.value), page: 1 })}>
            {PAGE_SIZES.map((size) => (
              <option key={size}>{size}</option>
            ))}
          </select>
        </label>
      </nav>
    </main>
  );
}
