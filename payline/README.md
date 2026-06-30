# PayLine Frontend

Dependency-light operational frontend for PayLine, the Property Line procure-to-pay and AP automation module.

Run from the PayLine project root:

```bash
PORT=4175 node frontend/server.mjs
```

Then open `http://127.0.0.1:4175`.

Primary files:

- `src/main.js`: application state, PayLine workflows, local pilot persistence, role behavior, extraction run state.
- `src/styles.css`: visual system, responsive layout, queue/workspace/table/mobile polish.
- `server.mjs`: local static server with support for frontend assets and `test-data/invoices`.
- `assets/brand/property-line-symbol.png`: Property Line brand symbol used by PayLine.
- `vendor/pdfjs`: bundled PDF.js runtime.

Smoke check:

```bash
node scripts/payline_branding_smoke.mjs
```

The current frontend uses browser local storage for pilot persistence. API-backed persistence, real OCR, hosted auth, and durable document storage are planned as incremental replacements, not broad rewrites.
