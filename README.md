# MedVault – registration & verification (frontend)

Plain HTML, CSS and JavaScript. No build step.

## Pages

- index.html – landing page
- registration.html – step 1 account type, step 2 details & licences, step 3 review & submit
  - registration.html#hospital / #pharmacy jumps straight to that form
  - registration.html?edit=MV-XXXXXX lets an applicant fix and resubmit
- status.html?id=MV-XXXXXX – applicant's verification status (under review, needs info, approved, rejected)
- admin.html – verification queue, checklist, approve / request more info / reject

## Files

- assets/css/styles.css – all styles (light + dark theme)
- assets/js/config.js – form fields, Nigerian states, checklists, API_BASE setting
- assets/js/store.js – data layer (localStorage now, Express API when API_BASE is set)
- assets/js/ui.js – theme, toast, formatting, icons, validation rules
- assets/js/registration.js, status.js, admin.js – one script per page

## Running it

Open with VS Code Live Server (or `python -m http.server`) and go to index.html.
Data is saved in the browser for now. "Reset demo data" on the admin page restores the samples.

## Connecting the backend

Set `API_BASE` in assets/js/config.js (e.g. "http://localhost:5000/api"). The endpoints the
frontend expects are listed at the top of assets/js/store.js. The backend must:

- hash passwords (the frontend never stores them)
- store uploaded files and return a `url` for each document
- protect admin routes so only platform admins can use them

---

## Added in stage 2: log in and pharmacy stock

New files (same folders as before):

| File                               | What it is                                                                                                                             |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `login.html`, `assets/js/login.js` | Log in page (hospitals, pharmacies and admins). Shows the wrong-password, locked and "still under review" messages.                    |
| `assets/js/auth.js`                | `MV.auth`: login, logout, session, `require(roles)` page guard, lockout (5 attempts → 15 min).                                         |
| `stock.html`, `assets/js/stock.js` | Pharmacy stock page: stats, search, filters, inline edit of quantity and price, Add medicine, CSV import preview, Confirm all, remove. |
| `assets/js/store.js`               | Now also has `MV.store.stock` (list, add, update, remove, confirmAll, importRows).                                                     |

Changed: `index.html`, `registration.js`, `status.js` (Log in buttons go to `login.html`; CSV template has an `expiry_date` column), `admin.html`/`admin.js` (admin only, Log out button).

### Demo accounts (browser demo mode only, password `Demo1234`)

- `admin@medvault.ng`: admin queue
- `ao@greenfieldpharmacy.ng`: Greenfield Pharmacy, approved, has 35 demo medicines
- `musa@crownpharmacy.ng`: Crown Pharmacy (Abuja), approved, with its own stock so search can compare two pharmacies
- `bola@lekkimedplus.ng`, `ibiere@baysidehospital.ng`: not approved yet, so you see the "under review" message
- Anyone who registers in the demo can log in after an admin approves them.
- Approved hospitals now land on the search page (`search.html`). To try reserving as a hospital, log in as admin, approve Bayside Specialist Hospital, then log in as `ibiere@baysidehospital.ng`.

### Rules in the stock page

- Quantity 0 = Out of stock, 10 or fewer = Low stock. Expired batches show "Expired" and are hidden from hospitals.
- Not confirmed for 6 hours = "call to confirm". Saving a quantity or price counts as confirming.
- Prices are typed in naira and stored in **kobo**.
- NAFDAC number format `A4-1234`. A CSV row with the same NAFDAC number + strength + form updates the existing listing.
- CSV columns: `generic_name, brand_name, strength, form, nafdac_number, expiry_date, quantity, price_naira` (dates as `2027-06-30` or `30/06/2027`).

### Backend routes to build (the pages call these when `API_BASE` is set)

```
POST   /auth/login   { email, password, remember } → { user:{name,email,role}, organization:{id,name,type} }
                     401 {code:"invalid"} · 423 {code:"locked",minutes} · 403 {code:"pending",status,organizationId}
POST   /auth/logout
GET    /organizations/:id/stock
POST   /organizations/:id/stock
PATCH  /organizations/:id/stock/:itemId          { quantity, priceKobo }
DELETE /organizations/:id/stock/:itemId
POST   /organizations/:id/stock/confirm-all
POST   /organizations/:id/stock/import           { rows:[item] } → { added, updated }
```

The guards in the browser are only a convenience. The backend must check the role and the organisation on every route (a pharmacy may only touch its own stock, only `admin` may review registrations), hash passwords (bcrypt/argon2) and do the lockout itself.
For the backend: `auth.js` also holds demo hashes in localStorage, so remove `seedDemo`/`saveCredentials` when you go live.

---

## Added in stage 3: public search and reservations, plus flowcharts

| File                                 | What it is                                                                                                                                |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `search.html`, `assets/js/search.js` | Public medicine search. No login to search, compare pharmacies or fill the basket. Login (hospital account) is only asked at **Reserve**. |
| `assets/js/store.js`                 | New `MV.store.market` (search, byKeys) and `MV.store.holds` (create, mine).                                                               |
| `docs/flowcharts/`                   | 7 flowcharts (SVG/PNG) and `index.html` to view them all. `engine.js` + `diagrams.js` regenerate the swimlane ones (`node build.js`).     |

How it works

- Search shows only approved pharmacies, in-date batches and quantity above 0. Stale listings (not confirmed for 6 h) say "Call to confirm".
- Basket is saved in the browser, so it survives the login detour.
- Reserve: not logged in → asked to log in → comes back to the basket. Pharmacy or admin accounts get "Hospital accounts only".
- Reserve creates a hold: a pickup code (shown as `ABC-DEF`), the patient's PIN (hashed, never stored in plain text), reserved units come off the shelf count, expires after `HOLD_HOURS` (24, in `config.js`). Payment is not handled by MedVault (out of scope in the outline): the patient pays at the pharmacy.
- Holds that pass their expiry go to Expired and give the stock back (demo: when any page reads holds; real backend: a scheduled job).

Backend routes (public ones need no login)

```
GET  /search?q=&state=&recent=1                  public
GET  /search/listings?keys=orgId:itemId,...      public
POST /holds        { pharmacyId, items:[{itemId,quantity}], patient:{name,phone}, pin }   hospital only
GET  /holds?mine=1                               hospital only
```

Hold status: `pending → ready → collected` (or `expired` / `cancelled`). The pharmacy "Hold requests" page (see Pending, mark Ready, verify code + PIN, mark Collected) is the next sprint.
