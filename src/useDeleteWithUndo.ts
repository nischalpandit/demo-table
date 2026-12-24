import { type QueryKey, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteOrder, type Order, type OrdersPage } from './api';

type Pending = { order: Order; snapshot: OrdersPage | undefined; queryKey: QueryKey };

export function useDeleteWithUndo(queryKey: QueryKey = ['orders'], delayMs = 5000) {
  const queryClient = useQueryClient();
  const [pendingOrder, setPendingOrder] = useState<Order | null>(null);
  const pending = useRef<Pending | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const flush = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    const current = pending.current;
    if (!current) return Promise.resolve();
    pending.current = null;
    setPendingOrder(null);
    return deleteOrder(current.order.id)
      .catch(() => {})
      .finally(() => {
        if (!pending.current) {
          queryClient.invalidateQueries({ queryKey: ['orders'] });
        }
      });
  }, [queryClient]);

  const remove = useCallback(
    (order: Order) => {
      void flush();
      const snapshot = queryClient.getQueryData<OrdersPage>(queryKey);
      queryClient.setQueryData<OrdersPage>(queryKey, (page) =>
        page && { ...page, items: page.items.filter((o) => o.id !== order.id), total: Math.max(0, page.total - 1) },
      );
      pending.current = { order, snapshot, queryKey };
      setPendingOrder(order);
      timer.current = setTimeout(() => void flush(), delayMs);
    },
    [flush, queryClient, queryKey, delayMs],
  );

  const undo = useCallback(() => {
    clearTimeout(timer.current);
    const current = pending.current;
    if (!current) return;
    pending.current = null;
    setPendingOrder(null);
    queryClient.setQueryData(current.queryKey, current.snapshot);
  }, [queryClient]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return { pendingOrder, remove, undo, flush };
}
