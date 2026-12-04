# Parts vendors & supplier catalog

## Adding a vendor (no API key needed)

Two ways, both plain bookkeeping:

1. **Supplier directory** — **Parts & Inventory → Vendors** (`/vendors`) → pick a supplier → **Add**. The record is created with the supplier's commercial portal URL; fill in the shop's account number, counter contact and phone. Office roles only (technicians can't open `/vendors` or `/api/suppliers`).
2. **Custom vendor** — same screen, **Custom vendor**, or **Parts → Vendors tab → Add Vendor**. Use this for local stores, dealership parts counters and one-off sellers.

A vendor record stores: name, contact, phone, email, address, commercial account number, ordering portal URL and notes. **Never** store a supplier website password in the app — sign in to the supplier's own portal.

Once a vendor exists it can be picked on:

- **Parts → Order** (purchase orders) — the PO's "copy order list" text is pasted into the supplier's portal or sent to the counter.
- **Job parts** — `vendorId` on each part for cost, markup and margin reporting.
- **Parts Search** — the "Check live at …" link opens that supplier's own search page with the part number.

## Supplier directory

`src/lib/suppliers.ts` is the single source: name, aliases (for matching invoice names like `AutoZone #4412`), category, commercial portal and public search URL. Add a supplier there and it appears in the directory and in parts search.

Covered today:

| Category | Suppliers |
| --- | --- |
| National chains | AutoZone, O'Reilly Auto Parts, NAPA Auto Parts, Advance Auto Parts, Carquest, Pep Boys |
| Jobbers / WDs | Worldpac (speedDIAL), Nexpart, Parts Authority, Factory Motor Parts, Parts Plus (WebShop), Auto Value, Bumper to Bumper |
| Regional | Baxter Auto Parts |
| Online | RockAuto |
| Specialty | Summit Racing, JEGS |
| Tires | Tire Rack, Discount Tire, Les Schwab |

Commercial portals: AutoZonePro.com, O'ReillyPro.com (also reachable through Nexpart), NAPAPROLink.com, my.advancepro.com, Carquest Pro, speeddial.worldpac.com, nexpart.com, partsplusportal.com, myplaceforparts.com.

`PARTSTECH_API_KEY` is the only key that turns on live pricing; it is independent of which vendors exist.

## Live pricing vs estimates

`GET /api/parts-search`:

- With `PARTSTECH_API_KEY` set, it queries PartsTech (`PARTSTECH_API_BASE_URL` overrides the host) and returns real supplier pricing/stock; rows carry `estimated: false`.
- Without it, it asks Claude for estimates across the `estimates: true` suppliers (AutoZone, O'Reilly, NAPA, Advance, Carquest, Worldpac). Rows carry `estimated: true`, and the UI requires a "I checked these at the supplier" checkbox before adding them to a job.
- With neither key, the page explains that search is not configured.

In the quote builder's **Find Parts** dialog, shelf stock is always searched first, and **Add a part manually** (description, part number, store cost, quantity) works with or without any API key. Line items store cost *before* markup — the quote applies the shop's parts markup once.

Adding a vendor never needs a key. Live pricing needs PartsTech (or a supplier-issued API such as a Worldpac speedDIAL API token, which is not wired yet).

## Why there is no API key in the Nexpart shop login

The Nexpart / AutoZone shop login (e.g. `3501410.nexpart.com`, the AutoZone seller on Nexpart) is an ordering front-end, not a developer portal. Signed in as a shop user it exposes Saved Orders, Activity Dashboard, Account/User Profile, Order Notifications, Repair Subscription and Site Options — there is no API, integration or token screen. Account Profile is additionally manager-mode only and covers contact details, password and "computer system type".

Programmatic catalog/ordering access is arranged at partner level:

- **PartsTech** — what this app already supports (`PARTSTECH_API_KEY`, api.partstech.com). Aggregates AutoZone Pro, O'Reilly, NAPA, Advance, Carquest, Worldpac and more; commercial signup required.
- **Nexpart / WHI Solutions** (an eBay company) — Nexpart integrations are certified shop-management-system partnerships; credentials are issued through that program, never self-service.
- **AutoZone electronic ordering** — electronic.ordering@autozone.com / 1-866-853-6459; AutoZone integrates with ALLDATA, Mitchell, ProTractor, R.O. Writer, Vast and similar systems.
- **Worldpac speedDIAL** — the one self-service credential path: a Worldpac account can create an API token under Settings → API Tokens (not wired yet).

Never commit supplier logins or store site passwords in the app; a vendor record holds only the shop's account number.

