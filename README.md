# E-commerce Traffic Analytics

A runnable portfolio edition of an e-commerce reporting dashboard. Explore a visit-to-order funnel, compare acquisition channels, and inspect discrepancies between an order feed and a settlement ledger.

All figures, order identifiers, and timestamps in the dashboard are generated fixtures. The snapshot date is fixed so screenshots, exports, and tests are reproducible.

## Run locally

Requires Node.js 20 or later. No dependencies or credentials are required.

```sh
node server.mjs
```

Open http://127.0.0.1:4173. Choose a 7-, 14-, or 30-day period and an acquisition channel. The dashboard compares totals with the previous period of the same length. Orders can be filtered by reconciliation status and paginated. The CSV export contains the currently selected period and channels.

The same reporting code is available through the local API.

- `GET /api/report?days=14&channel=search`
- `GET /api/report.csv?days=14&channel=search`

Channel IDs are `search`, `paid`, `direct`, and `referral`. Omit the channel to include all sources.

## Design

The synthetic event and ledger fixtures feed one reporting module. It aggregates daily traffic, calculates conversion from total orders and visits, reconciles order IDs and amounts, and classifies source freshness against the snapshot. The static build runs that same module in the browser, which lets the hosted portfolio demo operate without a backend service or login. The optional Node server serves the UI and exposes the report as JSON and CSV.

## Verify

```sh
node --test model.test.mjs
```
