const L = (name, label) => ({ name, label });
module.exports = {
/* ---------------------------------------------------------------- 01 */
"01-agile-in-sdlc": {
  title: "1. How Agile sits inside the SDLC (MedVault)",
  extra: 1,
  legend: [["Done", "done"], ["Still to do", "todo"]],
  lanes: [L("1 Planning and Analysis", "#D6F1DB"), L("2 UI/UX Design", "#D6F1DB"), L("3 Development (Agile sprints)", "#D6F1DB"), L("4 Testing", "#E4E7EA"), L("5 Implementation", "#E4E7EA"), L("6 Maintenance", "#E4E7EA")],
  nodes: [
    { id: "p1", l: 0, c: 0, t: "T", s: "done", text: "Read the product spec and project outline" },
    { id: "p2", l: 0, c: 1, s: "done", text: "List roles, rules and compliance: PCN, NAFDAC, NDPA" },
    { id: "p3", l: 0, c: 2, t: "db", s: "done", text: "Product backlog of user stories" },
    { id: "u1", l: 1, c: 3, s: "done", text: "Design the screens in Figma, review with the team" },
    { id: "s1", l: 2, c: 3, s: "done", text: "Sprint planning: pick stories" },
    { id: "s2", l: 2, c: 4, s: "done", text: "Build the stories (HTML, CSS, JS, then backend)" },
    { id: "s3", l: 2, c: 5, s: "done", text: "Sprint review: demo and feedback" },
    { id: "s4", l: 2, c: 6, s: "done", text: "Retrospective: what to improve" },
    { id: "s5", l: 2, c: 7, t: "d", s: "done", text: "Stories left in backlog?" },
    { id: "t1", l: 3, c: 7, s: "todo", text: "System testing: browser, mobile, security" },
    { id: "t2", l: 3, c: 8, t: "d", s: "todo", text: "Defects found?" },
    { id: "i1", l: 4, c: 8, s: "todo", text: "Host the API and MongoDB, set domain and HTTPS" },
    { id: "i2", l: 4, c: 9, t: "T", s: "todo", text: "Go live: onboard pharmacies and hospitals" },
    { id: "m1", l: 5, c: 9, s: "todo", text: "Fix bugs, add features, monitor" }
  ],
  edges: [
    { from: "p1", to: "p2" }, { from: "p2", to: "p3" },
    { from: "p3", to: "u1", s: "b", e: "l", label: "Stories to design", lp: [0, -6] },
    { from: "u1", to: "s1" },
    { from: "s1", to: "s2" }, { from: "s2", to: "s3" }, { from: "s3", to: "s4" }, { from: "s4", to: "s5" },
    { from: "s5", to: "s1", s: "t", e: "l", via: [[7, 1.66], [2.55, 1.66], [2.55, 2]], label: "Yes: next sprint", lp: [-80, 0] },
    { from: "s5", to: "t1", label: "No" },
    { from: "t1", to: "t2" },
    { from: "t2", to: "s1", s: "t", e: "b", via: [[8, 2.62], [3, 2.62]], label: "Yes: bugs go to the backlog", lp: [-40, 0], dash: true },
    { from: "t2", to: "i1", label: "No" },
    { from: "i1", to: "i2" }, { from: "i2", to: "m1" },
    { from: "m1", to: "p3", s: "r", e: "r", via: [[10.2, 5], [10.2, 0]], dash: true, label: "Feedback and new needs" }
  ]
},
/* ---------------------------------------------------------------- 04 */
"04-registration-and-verification": {
  title: "4. Registration and licence verification (front end, backend, MongoDB, admin)",
  legend: [["Start / end", "info"], ["Approved or active", "done"], ["Waiting or caution", "warn"], ["Error", "bad"], ["Database", "db"]],
  lanes: [L("Applicant (hospital or pharmacy)"), L("Front end"), L("Backend API"), L("MongoDB"), L("MedVault admin")],
  nodes: [
    { id: "a1", l: 0, c: 0, t: "T", s: "info", text: "Choose hospital or pharmacy" },
    { id: "a2", l: 0, c: 1, t: "io", text: "Fill in details, upload licence documents" },
    { id: "f1", l: 1, c: 2, t: "d", s: "warn", text: "Checks pass? email, phone, CAC, expiry" },
    { id: "b1", l: 2, c: 3, text: "POST /organizations" },
    { id: "b2", l: 2, c: 4, t: "d", s: "warn", text: "Server checks pass? fields, file type, size" },
    { id: "b3", l: 2, c: 5, text: "Sanitise input, hash the password" },
    { id: "b4", l: 2, c: 6, text: "Save organisation as UNDER REVIEW" },
    { id: "st", l: 0, c: 7, text: "Status page shows reference number and progress" },
    { id: "d1", l: 3, c: 6, t: "db", s: "db", text: "organizations, users, licence files" },
    { id: "m1", l: 4, c: 6, text: "Open queue and check documents" },
    { id: "m2", l: 4, c: 7, t: "d", s: "warn", text: "Licence real, in date, PCN or NAFDAC matches?" },
    { id: "b5", l: 2, c: 7, text: "Save decision, log it, notify applicant" },
    { id: "d2", l: 3, c: 8, t: "db", s: "db", text: "activity_logs" },
    { id: "r1", l: 0, c: 8, t: "d", s: "warn", text: "Result?" },
    { id: "ok", l: 0, c: 9, t: "T", s: "done", text: "APPROVED: account can log in" },
    { id: "no", l: 0, c: 10, t: "T", s: "bad", text: "REJECTED: cannot log in" }
  ],
  edges: [
    { from: "a1", to: "a2" }, { from: "a2", to: "f1", s: "b", e: "l" },
    { from: "f1", to: "a2", s: "t", e: "r", label: "No: show errors", dash: true, via: [[2, 0]] },
    { from: "f1", to: "b1", label: "Yes", s: "r", e: "t" },
    { from: "b1", to: "b2" },
    { from: "b2", to: "a2", s: "t", e: "t", via: [[4, -0.37], [1, -0.37]], label: "No: 400 error", dash: true, lp: [-40, 0] },
    { from: "b2", to: "b3", label: "Yes" }, { from: "b3", to: "b4" },
    { from: "b4", to: "d1" },
    { from: "b4", to: "st", s: "t", e: "l", label: "Show status", via: [[6, 0]], lp: [-18, 0] },
    { from: "d1", to: "m1" }, { from: "m1", to: "m2" },
    { from: "m2", to: "b5", label: "Decision and note" },
    { from: "b5", to: "d2", s: "r", e: "t", dash: true },
    { from: "b5", to: "st", dash: true, label: "Notify", lp: [-12, 0] },
    { from: "st", to: "r1" },
    { from: "r1", to: "ok", label: "Approved" },
    { from: "r1", to: "no", s: "b", e: "b", via: [[8, 0.37], [10, 0.37]], label: "Rejected", lp: [0, 0] },
    { from: "r1", to: "a2", s: "t", e: "t", via: [[8, -0.37], [1, -0.37]], label: "Needs info: fix and resubmit", dash: true, lp: [120, 0] }
  ]
},
/* ---------------------------------------------------------------- 05a */
"05a-login-and-access": {
  title: "5a. Log in, lockout and role-based landing page",
  legend: [["Start", "info"], ["Success", "done"], ["Message to user", "warn"], ["Error", "bad"], ["Database", "db"]],
  lanes: [L("User"), L("Backend API"), L("MongoDB"), L("Page the user lands on")],
  nodes: [
    { id: "u1", l: 0, c: 0, t: "T", s: "info", text: "Open the log in page" },
    { id: "u2", l: 0, c: 1, t: "io", text: "Enter email and password" },
    { id: "b1", l: 1, c: 2, text: "POST /auth/login" },
    { id: "b2", l: 1, c: 3, t: "d", s: "warn", text: "Account locked?" },
    { id: "m1", l: 0, c: 3, s: "bad", text: "Locked for 15 minutes" },
    { id: "b3", l: 1, c: 4, t: "d", s: "warn", text: "Password correct?" },
    { id: "m2", l: 0, c: 4, s: "bad", text: "Incorrect email or password (5th fail locks)" },
    { id: "d1", l: 2, c: 4, t: "db", s: "db", text: "users, organizations" },
    { id: "b4", l: 1, c: 5, t: "d", s: "warn", text: "Organisation approved?" },
    { id: "m3", l: 0, c: 5, s: "warn", text: "Still under review, link to status page" },
    { id: "b5", l: 1, c: 6, text: "Create session cookie, write activity log" },
    { id: "d2", l: 2, c: 6, t: "db", s: "db", text: "activity_logs" },
    { id: "b6", l: 1, c: 7, t: "d", s: "warn", text: "Which role?" },
    { id: "r1", l: 3, c: 7, t: "T", s: "done", text: "Hospital: search page" },
    { id: "r2", l: 3, c: 8, t: "T", s: "done", text: "Pharmacy: stock page" },
    { id: "r3", l: 3, c: 9, t: "T", s: "done", text: "Admin: verification queue" }
  ],
  edges: [
    { from: "u1", to: "u2" }, { from: "u2", to: "b1", s: "b", e: "l" },
    { from: "b1", to: "b2" },
    { from: "b2", to: "m1", label: "Yes" }, { from: "b2", to: "b3", label: "No" },
    { from: "d1", to: "b3", dash: true, label: "Look up", lp: [30, 0] },
    { from: "b3", to: "m2", label: "No" }, { from: "b3", to: "b4", label: "Yes" },
    { from: "b4", to: "m3", label: "No" }, { from: "b4", to: "b5", label: "Yes" },
    { from: "b5", to: "d2", dash: true }, { from: "b5", to: "b6" },
    { from: "b6", to: "r1", label: "hospital" },
    { from: "b6", to: "r2", s: "r", e: "t", label: "pharmacy" },
    { from: "b6", to: "r3", s: "r", e: "t", label: "admin" }
  ]
},
/* ---------------------------------------------------------------- 05b */
"05b-pharmacy-stock-management": {
  title: "5b. Pharmacy adds or uploads stock",
  legend: [["Start", "info"], ["Success", "done"], ["Error", "bad"], ["Database", "db"]],
  lanes: [L("Pharmacy user"), L("Backend API"), L("MongoDB"), L("Hospitals")],
  nodes: [
    { id: "p1", l: 0, c: 0, t: "T", s: "info", text: "Open the stock page" },
    { id: "p2", l: 0, c: 1, t: "io", text: "Add one medicine, edit a row, or upload a CSV" },
    { id: "b1", l: 1, c: 2, text: "POST or PATCH the stock routes" },
    { id: "b2", l: 1, c: 3, text: "RBAC: only this pharmacy's own stock" },
    { id: "b3", l: 1, c: 4, t: "d", s: "warn", text: "Rows valid? NAFDAC, expiry, qty, price" },
    { id: "e1", l: 0, c: 4, s: "bad", text: "Show errors, skip bad rows, fix and upload again" },
    { id: "b4", l: 1, c: 5, text: "Save price in kobo, stamp last confirmed" },
    { id: "d1", l: 2, c: 5, t: "db", s: "db", text: "inventory" },
    { id: "b5", l: 1, c: 6, text: "Write activity log" },
    { id: "d2", l: 2, c: 6, t: "db", s: "db", text: "activity_logs" },
    { id: "h1", l: 3, c: 5, t: "T", s: "done", text: "Listing appears in public search" },
    { id: "h2", l: 3, c: 7, s: "warn", text: "After 6 h unconfirmed: shows call to confirm" }
  ],
  edges: [
    { from: "p1", to: "p2" }, { from: "p2", to: "b1", s: "b", e: "l" },
    { from: "b1", to: "b2" }, { from: "b2", to: "b3" },
    { from: "b3", to: "e1", label: "No" },
    { from: "e1", to: "p2", s: "l", e: "r", dash: true },
    { from: "b3", to: "b4", label: "Yes" },
    { from: "b4", to: "d1" }, { from: "b4", to: "b5" }, { from: "b5", to: "d2", dash: true },
    { from: "d1", to: "h1" },
    { from: "h1", to: "h2", dash: true, label: "Hourly job" }
  ]
},
/* ---------------------------------------------------------------- 06 */
"06-search-reserve-and-pickup": {
  title: "6. Search without login, reserve at checkout, pick up with code and PIN",
  legend: [["Start", "info"], ["Success", "done"], ["Decision or caution", "warn"], ["Error", "bad"], ["Database", "db"], ["Timed job", "todo"]],
  lanes: [L("Guest, then hospital user"), L("Front end (browser)"), L("Backend API"), L("MongoDB"), L("Partner pharmacy")],
  nodes: [
    { id: "g1", l: 0, c: 0, t: "T", s: "info", text: "Open search page, no login" },
    { id: "g2", l: 0, c: 1, t: "io", text: "Type medicine name, choose state" },
    { id: "a1", l: 2, c: 2, text: "GET /search (public)" },
    { id: "d1", l: 3, c: 2, t: "db", s: "db", text: "inventory + approved pharmacies" },
    { id: "g3", l: 0, c: 3, text: "Compare pharmacies: price, quantity, last confirmed" },
    { id: "f1", l: 1, c: 4, text: "Add to basket (kept in the browser)" },
    { id: "g5", l: 0, c: 5, t: "d", s: "warn", text: "Reserve at checkout: logged in as hospital?" },
    { id: "f2", l: 1, c: 6, s: "warn", text: "Log in or register, basket is kept" },
    { id: "g6", l: 0, c: 6, t: "io", text: "Enter patient name, phone, choose a PIN" },
    { id: "a2", l: 2, c: 7, text: "POST /holds (hospital only)" },
    { id: "a3", l: 2, c: 8, t: "d", s: "warn", text: "Stock still available?" },
    { id: "f3", l: 1, c: 8, s: "bad", text: "Show how many are left, update basket" },
    { id: "a4", l: 2, c: 9, text: "Take stock off shelf, hash PIN, make pickup code, notify pharmacy" },
    { id: "d2", l: 3, c: 9, t: "db", s: "db", text: "holds: PENDING" },
    { id: "p1", l: 4, c: 10, text: "Prepare order, mark READY, SMS the patient" },
    { id: "p3", l: 4, c: 11, t: "io", text: "Patient shows code, PIN and photo ID" },
    { id: "p4", l: 4, c: 12, t: "d", s: "warn", text: "Code and PIN match, not expired?" },
    { id: "p5", l: 4, c: 13, t: "T", s: "done", text: "COLLECTED: pay at pharmacy" },
    { id: "p6", l: 3, c: 12, s: "bad", text: "Refuse, patient tries again" },
    { id: "j1", l: 2, c: 11, s: "todo", text: "Hourly job: holds older than 24 h" },
    { id: "x1", l: 3, c: 11, t: "T", s: "todo", text: "EXPIRED: stock returned" }
  ],
  edges: [
    { from: "g1", to: "g2" }, { from: "g2", to: "a1", s: "b", e: "l" },
    { from: "d1", to: "a1", dash: true, label: "Read", lp: [28, 0] },
    { from: "a1", to: "g3", s: "t", e: "l", label: "Results", lp: [0, 30] },
    { from: "g3", to: "f1", s: "r", e: "t" },
    { from: "f1", to: "g5", s: "r", e: "l", via: [[4.5, 1], [4.5, 0]] },
    { from: "g5", to: "f2", s: "b", e: "l", label: "No" },
    { from: "f2", to: "g6", dash: true, label: "After log in", lp: [34, 0] },
    { from: "g5", to: "g6", label: "Yes" },
    { from: "g6", to: "a2", s: "r", e: "t" },
    { from: "a2", to: "a3" },
    { from: "a3", to: "f3", label: "No: 409", lp: [40, 0] },
    { from: "f3", to: "f1", s: "b", e: "b", via: [[8, 1.4], [4, 1.4]], dash: true, label: "Change quantity", lp: [-60, 0] },
    { from: "a3", to: "a4", label: "Yes" },
    { from: "a4", to: "d2" },
    { from: "a4", to: "p1", s: "r", e: "t", label: "Notify", lp: [0, 0] },
    { from: "p1", to: "p3" }, { from: "p3", to: "p4" },
    { from: "p4", to: "p5", label: "Yes" },
    { from: "p4", to: "p6", label: "No" },
    { from: "j1", to: "x1", label: "Expire" },
    { from: "p3", to: "x1", dash: true, label: "Not collected in 24 h", lp: [-8, 0] }
  ]
}
};
