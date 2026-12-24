# demo-table

Small React + Express app that lists orders from a mock API.

- `npm install`
- `npm run dev` starts the API on port 3001 and Vite on its default port
- `npm test` runs the server and client tests

The API lives in `server/`. It has random latency (50 to 1500 ms) on purpose.
Set `API_LATENCY_MS` (for example `API_LATENCY_MS=300 npm run dev`) to use one fixed latency instead.

## The orders table

- Search, filters (customer, status, from/to date, both inclusive), sort, page and page size are kept in the URL, for
  example `/?customer=Carla&status=pending&from=2025-03-01&to=2025-08-31&sort=total&dir=desc`, so a link reopens the
  same view.
- The Customer and Status lists are built from the rows on the current page.
- The total amount above the table covers every order matching the search and filters, not just the page.
- Export CSV downloads only the page on screen.
- Deleting a row hides it at once and sends the delete after 5 seconds, unless you press Undo.

## API

Other clients depend on these endpoints, so change existing ones only in a backward-compatible way; add new ones instead.

| Endpoint | Params | Returns |
| --- | --- | --- |
| `GET /api/orders` | filters, `sort`, `dir`, `limit` (max 100), `page` or `cursor` | `{ items, total, nextCursor }` |
| `GET /api/orders/export` | filters, `sort`, `dir`, optional `page` + `limit` | CSV of the matching rows (one page if `page` is given) |
| `GET /api/orders/summary` | filters | `{ count, amount }` for all matching orders |
| `GET /api/orders/facets` | filters | customers and statuses with counts, each ignoring its own filter |
| `POST /api/orders` | order fields | the new order |
| `DELETE /api/orders/:id` | | 204, or 404 if not found |

Filters are `q` (customer, status or exact ID), `customer` (exact name, any case), `status`, `from` and `to`
(`YYYY-MM-DD`, inclusive).
