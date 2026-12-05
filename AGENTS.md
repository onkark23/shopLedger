# ShopLedger agent guide

## Project scope

ShopLedger is a Node.js/Express application for retail and wholesale billing, inventory, Khata customer credit, settlements, and GST invoices. Work from this directory, which contains `package.json` and `server.js`.

## Project map

- `server.js`: Express setup, static frontend, `/api` route mounting, and `/orders/:id/invoice` HTML rendering. Exports the app; listens only when run directly.
- `config.js`: Port, shop details, GST configuration, coupon definitions, inventory settings, and admin key.
- `routes/`: HTTP handlers for products, orders, customers, reports, pricing preview, and admin export. Routes read the database and persist mutations.
- `lib/store.js`: Synchronous JSON database reads and whole-file writes, structure defaults, and bounded audit log.
- `lib/pricing.js`, `lib/tax.js`, `lib/coupons.js`: Checkout totals, GST resolution and splitting, and coupon validation and discounts.
- `lib/orders.js`, `lib/inventory.js`, `lib/ledger.js`: Order lifecycle, stock changes, customer credit, and settlements.
- `lib/invoice.js`: Printable HTML invoice and its separate financial calculations.
- `lib/reports.js`, `lib/dates.js`: Dashboard/reconciliation figures and date utilities.
- `public/index.html`: Static frontend entry point. Inspect it before assuming frontend tooling or behavior.
- `data/db.json`: Persistent products, orders, customers, settlements, audit entries, and ID counters. Treat it as business data.
- `docs/`: Existing project documentation and diagrams.

## Commands and validation

- Install dependencies when needed with `npm ci` if a lockfile is present, otherwise `npm install`. Avoid changing dependency versions unless the task requires it.
- Start with `npm start` (runs `node server.js`). Default port is 3000; override with `PORT`.
- `npm test` currently runs a placeholder that exits with failure. Do not report it as a passing test suite.
- No build or lint script is defined. Use `node --check <changed-file.js>` for JavaScript syntax checks and focused checks appropriate to the change.
- For financial, inventory, or ledger changes, add or run focused regression checks using isolated fixture data. Report what was checked and any gaps.
- Run mutating HTTP checks only against an isolated project copy with a disposable database. The store path is fixed relative to `lib/store.js`; changing the working directory alone does not isolate it.

## Working conventions

- Follow the surrounding CommonJS style: `require`, `module.exports`/`exports`, two-space indentation, semicolons, and existing function patterns. Avoid unrelated rewrites or framework migrations.
- Keep business rules in `lib/` and request/response handling in `routes/`. Preserve existing response shapes unless the requested change requires otherwise.
- Validate external inputs on the server, including finite numeric values, quantities, IDs, payment modes, statuses, and settlement amounts. Browser checks are insufficient.
- Escape user-controlled values in rendered HTML. Keep customer data and credentials out of logs, examples, and documentation.
- Read relevant code before relying on comments; some comments describe older or unfinished behavior.
- Inspect the working tree before editing and preserve unrelated user changes, including untracked files. Do not regenerate the lockfile for documentation-only changes.
- Keep explanations direct and concise. Distinguish code observations from assumptions, and finish with the changes, validation, and material limitations.

## Pricing and invoice behavior

- Checkout in `routes/orders.js` resolves product prices and HSN values from the database, normalizes and validates the coupon, and calls `pricing.computeTotals`.
- Checkout discounts the pre-tax subtotal, apportions the discount across lines, rounds line values to two decimals, and applies each line's GST rate to its discounted taxable amount. `tax.getRateForItem` checks a numeric `gstRate`, then an exact HSN key, then the default rate.
- The order route currently copies HSN but not a product's explicit `gstRate` into order items. Do not assume explicit product rates reach checkout or saved orders.
- Orders persist subtotal, discount, tax, total, and item snapshots; the returned pricing line breakdown and CGST/SGST values are not persisted by `orders.add`.
- `invoice.computeInvoiceFigures` independently recalculates figures. It ignores HSN slabs, uses a truthy item `gstRate` divided by 100 or the default rate, and calculates percent discounts on subtotal plus tax without checkout's active/minimum/cap checks.
- Invoice totals can therefore differ from saved order totals. The renderer displays a reconciliation notice, and reports also use invoice calculations. Treat this as an existing discrepancy, not an approved accounting rule.
- When changing pricing, trace preview, order creation, persistence, invoice rendering, and reconciliation together. Do not silently recalculate historical orders or change configured GST policy.
- Cover mixed GST slabs, unknown HSN fallback, coupon minimums/caps/inactive codes, rounding boundaries, and stored-versus-rendered totals when relevant.

## Data integrity and known pitfalls

- `store.write` replaces the entire database directly, without atomic replacement or a locking mechanism. Do not introduce background writers or assume concurrent processes are safe.
- Do not reset, seed, reformat, or overwrite `data/db.json` for routine development or verification. Any requested data migration needs an explicit, reviewable approach and recovery plan.
- Order creation deducts physical stock and may charge Khata before saving the order, audit entry, and database. Check these effects together when changing the flow.
- Inventory checks currently reject quantities equal to sellable stock and check duplicate product lines separately. Review these edge cases for stock-related tasks.
- Cancellation calls `inventory.release`, but that function looks for `productId` while saved order lines use `id`, and changes reserved stock rather than restoring physical stock. Do not assume cancellation restores inventory correctly.
- Dates are stored as `DD/MM/YYYY`; existing normalization still returns that format. Lexical sorting/comparison is not chronological across months or years.
- Admin export uses a configured key in the query string. Do not copy the key into new files or assume this provides general API authentication.
- Fix these issues when within the requested scope; otherwise call out relevant limitations without broadening the task into an unrelated rewrite.
