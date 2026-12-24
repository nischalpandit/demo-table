import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteOrder, type Order } from './api';

type Options = { delayMs?: number; onError?: (message: string) => void };

/**
 * Delete with undo. A deleted order is hidden at once and the request is sent after `delayMs` unless undone.
 *
 * `hidden` holds every order that is waiting for its undo window or for its request. The caller leaves these
 * out of whatever it shows, whatever the server returns, so a reload in the meantime (paging, a filter change,
 * the window regaining focus, a bulk delete) cannot bring the row back. An order leaves `hidden` on undo, or
 * once its request has finished and the lists have been reloaded.
 */
export function useDeleteWithUndo({ delayMs = 5000, onError }: Options = {}) {
  const queryClient = useQueryClient();
  const [pendingOrder, setPendingOrder] = useState<Order | null>(null);
  const [hidden, setHidden] = useState<ReadonlyMap<number, Order>>(new Map());
  const pending = useRef<Order | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const unhide = useCallback(
    (id: number) =>
      setHidden((prev) => {
        const next = new Map(prev);
        next.delete(id);
        return next;
      }),
    [],
  );

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const order = pending.current;
    if (!order) return;
    pending.current = null;
    setPendingOrder(null);
    deleteOrder(order.id)
      .catch((e: Error) => onError?.(`Could not delete order ${order.id}: ${e.message}`))
      .then(() => queryClient.invalidateQueries({ queryKey: ['orders'] }))
      .finally(() => unhide(order.id));
  }, [queryClient, onError, unhide]);

  const remove = useCallback(
    (order: Order) => {
      flush();
      pending.current = order;
      setPendingOrder(order);
      setHidden((prev) => new Map(prev).set(order.id, order));
      timer.current = setTimeout(flush, delayMs);
    },
    [flush, delayMs],
  );

  const undo = useCallback(() => {
    clearTimeout(timer.current);
    const order = pending.current;
    if (!order) return;
    pending.current = null;
    setPendingOrder(null);
    unhide(order.id);
  }, [unhide]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return { pendingOrder, hidden, remove, undo };
}
