import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteOrder, type Order, type OrdersPage } from './api';

type Pending = { order: Order; snapshot: OrdersPage | undefined };

export function useDeleteWithUndo(delayMs = 5000) {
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
      const snapshot = queryClient.getQueryData<OrdersPage>(['orders']);
      queryClient.setQueryData<OrdersPage>(['orders'], (page) =>
        page && { ...page, items: page.items.filter((o) => o.id !== order.id), total: page.total - 1 },
      );
      pending.current = { order, snapshot };
      setPendingOrder(order);
      timer.current = setTimeout(flush, delayMs);
    },
    [flush, queryClient, delayMs],
  );

  const undo = useCallback(() => {
    clearTimeout(timer.current);
    const current = pending.current;
    if (!current) return;
    pending.current = null;
    setPendingOrder(null);
    queryClient.setQueryData(['orders'], current.snapshot);
  }, [queryClient]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return { pendingOrder, remove, undo };
}
