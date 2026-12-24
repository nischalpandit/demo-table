import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteOrder, type Order, type OrdersPage, type Summary } from './api';

type Pending = {
  order: Order;
  pageKey: QueryKey;
  summaryKey: QueryKey;
  page: OrdersPage | undefined;
  summary: Summary | undefined;
};

/**
 * Hides the row at once and sends the delete after `delayMs` unless undone.
 * `pageKey` is the cached page on screen and `summaryKey` the cached summary of the same filters;
 * both are updated optimistically and restored on undo.
 */
export function useDeleteWithUndo(pageKey: QueryKey, summaryKey: QueryKey, delayMs = 5000) {
  const queryClient = useQueryClient();
  const [pendingOrder, setPendingOrder] = useState<Order | null>(null);
  const pending = useRef<Pending | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const current = pending.current;
    if (!current) return;
    pending.current = null;
    setPendingOrder(null);
    deleteOrder(current.order.id).finally(() => queryClient.invalidateQueries({ queryKey: ['orders'] }));
  }, [queryClient]);

  const remove = useCallback(
    (order: Order) => {
      flush();
      const page = queryClient.getQueryData<OrdersPage>(pageKey);
      const summary = queryClient.getQueryData<Summary>(summaryKey);
      queryClient.setQueryData<OrdersPage>(pageKey, (p) =>
        p && { ...p, items: p.items.filter((o) => o.id !== order.id), total: p.total - 1 },
      );
      queryClient.setQueryData<Summary>(summaryKey, (s) =>
        s && { count: s.count - 1, amount: (Math.round(s.amount * 100) - Math.round(order.total * 100)) / 100 },
      );
      pending.current = { order, pageKey, summaryKey, page, summary };
      setPendingOrder(order);
      timer.current = setTimeout(flush, delayMs);
    },
    [flush, queryClient, delayMs, pageKey, summaryKey],
  );

  const undo = useCallback(() => {
    clearTimeout(timer.current);
    const current = pending.current;
    if (!current) return;
    pending.current = null;
    setPendingOrder(null);
    queryClient.setQueryData(current.pageKey, current.page);
    queryClient.setQueryData(current.summaryKey, current.summary);
  }, [queryClient]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return { pendingOrder, remove, undo };
}
