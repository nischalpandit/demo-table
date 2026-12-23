# demo-table

Small React + Express app that lists orders from a mock API.

- `npm install`
- `npm run dev` starts the API on port 3001 and Vite on its default port
- `npm test` runs the server and client tests

The API lives in `server/`. It has random latency (50 to 1500 ms) on purpose.
Set `API_LATENCY_MS` (for example `API_LATENCY_MS=300 npm run dev`) to use one fixed latency instead.
