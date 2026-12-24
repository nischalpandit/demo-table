// Drives the real App against the real Express app, so paging, filters, totals and deletes behave as in production.
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import request from 'supertest';
import { createApp } from '../server/app';
import { App } from './App';

const UNDO_MS = 200;

let server: ReturnType<typeof createApp>;
let deletes: string[];

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  deletes = [];
  server = createApp({ minLatencyMs: 0, maxLatencyMs: 0 });
  vi.stubGlobal('fetch', async (url: string, init?: { method?: string }) => {
    const isDelete = init?.method === 'DELETE';
    if (isDelete) deletes.push(url);
    const res = isDelete ? await request(server).delete(url) : await request(server).get(url);
    return { ok: res.status < 400, status: res.status, json: async () => res.body, blob: async () => new Blob([res.text]) };
  });
});

afterEach(() => {
  focusManager.setFocused(undefined);
  vi.unstubAllGlobals();
});

const renderApp = async (url = '/') => {
  window.history.replaceState(null, '', url);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <App undoMs={UNDO_MS} />
    </QueryClientProvider>,
  );
  await screen.findByText(/^Showing/);
};

const row = (id: number) => screen.queryByLabelText(`Select order ${id}`);
const rowIds = () =>
  screen.getAllByLabelText(/^Select order /).map((el) => Number(el.getAttribute('aria-label')!.split(' ').pop()));
const showing = () => screen.getByText(/^Showing|^No orders/).textContent;
const banner = () => screen.queryByText(/deleted\./);
const deleteRow = (id: number) => fireEvent.click(row(id)!.closest('tr')!.querySelector('button')!);
const waitForUndoWindow = () => act(() => new Promise((resolve) => setTimeout(resolve, UNDO_MS + 50)));
const serverHas = async (id: number) =>
  (await request(server).get('/api/orders').query({ q: String(id) })).body.items.some((o: { id: number }) => o.id === id);

describe('delete with undo against the real API', () => {
  it('restores a row deleted from a filtered, sorted second page without contacting the server', async () => {
    await renderApp('/?status=pending&sort=total&dir=desc&page=2');
    const [id] = rowIds();
    const before = showing();
    deleteRow(id);
    expect(row(id)).toBeNull();
    fireEvent.click(screen.getByText('Undo'));
    expect(row(id)).not.toBeNull();
    expect(showing()).toBe(before);
    await waitForUndoWindow();
    expect(deletes).toEqual([]);
  });

  it('keeps the row hidden when paging away and back during the undo window, then deletes it', async () => {
    await renderApp();
    deleteRow(1);
    expect(showing()).toBe('Showing 1–19 of 239');
    fireEvent.click(screen.getByText('Next'));
    await waitFor(() => expect(row(21)).not.toBeNull());
    fireEvent.click(screen.getByText('Previous'));
    await waitFor(() => expect(row(2)).not.toBeNull());
    expect(row(1)).toBeNull();
    expect(banner()).not.toBeNull();

    await waitForUndoWindow();
    await waitFor(() => expect(showing()).toBe('Showing 1–20 of 239'));
    expect(row(1)).toBeNull();
    expect(await serverHas(1)).toBe(false);
  });

  it('keeps the row hidden when the window regains focus and the table reloads', async () => {
    await renderApp();
    deleteRow(1);
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(row(1)).toBeNull();
    expect(showing()).toBe('Showing 1–19 of 239');
  });

  it('keeps an undoable row hidden while a bulk delete reloads the table, then deletes both', async () => {
    await renderApp();
    deleteRow(1);
    fireEvent.click(screen.getByLabelText('Select order 2'));
    fireEvent.click(screen.getByText('Delete selected (1)'));
    await waitFor(() => expect(row(2)).toBeNull());
    expect(row(1)).toBeNull();
    expect(banner()).not.toBeNull();

    await waitForUndoWindow();
    await waitFor(() => expect(showing()).toBe('Showing 1–20 of 238'));
    expect(rowIds()[0]).toBe(3);
  });

  it('takes a hidden row out of the total amount and puts it back on undo', async () => {
    await renderApp('/?customer=Carla');
    const amount = () => screen.getByText(/^Total amount/).textContent;
    await waitFor(() => expect(amount()).not.toContain('…'));
    const before = amount();
    const [id] = rowIds();
    deleteRow(id);
    expect(amount()).not.toBe(before);
    fireEvent.click(screen.getByText('Undo'));
    expect(amount()).toBe(before);
  });

  it('drops a row from the selection when it is deleted on its own', async () => {
    await renderApp();
    fireEvent.click(screen.getByLabelText('Select order 1'));
    fireEvent.click(screen.getByLabelText('Select order 2'));
    deleteRow(1);
    expect(screen.getByText('Delete selected (1)')).toBeTruthy();
  });

  it('moves back a page once the last row on the last page has been deleted', async () => {
    await renderApp('/?page=12');
    for (const id of rowIds().slice(0, -1)) fireEvent.click(screen.getByLabelText(`Select order ${id}`));
    fireEvent.click(screen.getByText('Delete selected (19)'));
    await waitFor(() => expect(rowIds()).toEqual([240]));

    deleteRow(240);
    expect(window.location.search).toBe('?page=12'); // stays while undo is possible
    await waitForUndoWindow();
    await waitFor(() => expect(window.location.search).toBe('?page=11'));
    await waitFor(() => expect(showing()).toBe('Showing 201–220 of 220'));
  });
});

describe('failed deletes against the real API', () => {
  it('reports a bulk delete that partly fails and still shows the result of the rest', async () => {
    await renderApp();
    fireEvent.click(screen.getByLabelText('Select order 1'));
    fireEvent.click(screen.getByLabelText('Select order 2'));
    await request(server).delete('/api/orders/2'); // another client got there first

    fireEvent.click(screen.getByText('Delete selected (2)'));
    expect((await screen.findByRole('alert')).textContent).toBe('Could not delete order 2');
    await waitFor(() => expect(row(1)).toBeNull());
    expect(row(2)).toBeNull();
    expect(screen.getByText('Delete selected (0)')).toBeTruthy();
    expect(showing()).toBe('Showing 1–20 of 238');
  });

  it('reports a single delete that fails', async () => {
    await renderApp();
    await request(server).delete('/api/orders/1'); // another client got there first
    deleteRow(1);
    await waitForUndoWindow();
    expect((await screen.findByRole('alert')).textContent).toBe('Could not delete order 1: Delete failed: 404');
    await waitFor(() => expect(showing()).toBe('Showing 1–20 of 239'));
    expect(row(1)).toBeNull();
  });
});
