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
