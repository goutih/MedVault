/* =========================================================
   MedVault – pharmacy stock page
   Table with inline editing, Add medicine, CSV import preview.
   Prices are typed in naira and stored in kobo.
   ========================================================= */
(function () {
  const { $, $$, esc, toast, timeAgo, dateOnly, isExpired, icons, fileSize } =
    MV.ui;

  const STALE_HOURS = MV.config.STALE_AFTER_HOURS || 6; // older than this shows "call to confirm"
  const LOW_AT = MV.config.LOW_STOCK_AT || 10; // this many units or fewer counts as low stock
  const PAGE_SIZE = 8;
  const FORMS = [
    "Tablet",
    "Capsule",
    "Syrup",
    "Suspension",
    "Injection",
    "Inhaler",
    "Cream",
    "Drops",
    "Sachet",
    "Other",
  ];
  const CSV_HEADERS = [
    "generic_name",
    "brand_name",
    "strength",
    "form",
    "nafdac_number",
    "expiry_date",
    "quantity",
    "price_naira",
  ];
  const CSV_REQUIRED = [
    "generic_name",
    "strength",
    "form",
    "nafdac_number",
    "expiry_date",
    "quantity",
    "price_naira",
  ];
  const CSV_EXAMPLE = [
    "Riluzole",
    "Rilutek",
    "50 mg",
    "Tablet",
    "A4-1234",
    "2027-06-30",
    "12",
    "48000",
  ];
  const MAX_CSV_BYTES = 2e6,
    MAX_CSV_ROWS = 2000;

  const state = {
    session: null,
    items: [],
    filter: "all",
    q: "",
    page: 1,
    dirty: {},
    removeId: null,
    csv: null,
  };

  /* ---------- helpers ---------- */
  const naira = (kobo) =>
    (kobo / 100).toLocaleString("en-NG", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  const ageHours = (it) => (Date.now() - new Date(it.confirmedAt)) / 3600e3;
  const isStale = (it) => ageHours(it) > STALE_HOURS;
  function statusOf(it) {
    if (isExpired(it.expiry)) return "expired";
    if (it.quantity <= 0) return "out_of_stock";
    return it.quantity <= LOW_AT ? "low_stock" : "in_stock";
  }
  const STATUS_TEXT = {
    in_stock: "In stock",
    low_stock: "Low stock",
    out_of_stock: "Out of stock",
    expired: "Expired",
  };
  const initials = (name) =>
    name
      .split(/\s+/)
      .map((w) => w[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();

  /* ---------- validation (shared by the Add form and CSV rows) ---------- */
  function parseDate(v) {
    v = (v || "").trim();
    let m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) {
      const d = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (d) m = [0, d[3], d[2].padStart(2, "0"), d[1].padStart(2, "0")];
    }
    if (!m) return null;
    const iso = `${m[1]}-${m[2]}-${m[3]}`,
      t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); // UTC so the user's time zone can't shift the day
    return t.getUTCFullYear() !== +m[1] ||
      t.getUTCMonth() !== +m[2] - 1 ||
      t.getUTCDate() !== +m[3]
      ? null
      : iso;
  }
  /* raw = { generic, brand, strength, form, nafdac, expiry, quantity, price } (all strings) */
  function validateItem(raw) {
    const e = {};
    const generic = (raw.generic || "").trim(),
      strength = (raw.strength || "").trim(),
      nafdac = (raw.nafdac || "").trim().toUpperCase();
    if (!generic) e.generic = "Enter the generic name";
    if (!strength) e.strength = "Enter the strength, like 50 mg";
    const form = FORMS.find(
      (f) => f.toLowerCase() === (raw.form || "").trim().toLowerCase(),
    );
    if (!form)
      e.form = raw.form ? "Use one of: " + FORMS.join(", ") : "Choose the form";
    if (!nafdac) e.nafdac = "Enter the NAFDAC number";
    else if (!/^[A-Z0-9]{1,3}-\d{3,6}$/.test(nafdac))
      e.nafdac = "Use the format A4-1234";
    const expiry = parseDate(raw.expiry);
    if (!(raw.expiry || "").trim()) e.expiry = "Enter the batch expiry date";
    else if (!expiry) e.expiry = "Use a date like 2027-06-30";
    else if (isExpired(expiry)) e.expiry = "This batch has already expired";
    const qs = String(raw.quantity ?? "")
      .trim()
      .replace(/,/g, "");
    let quantity = NaN;
    if (qs === "") e.quantity = "Enter the quantity";
    else if (!/^-?\d+(\.\d+)?$/.test(qs))
      e.quantity = "Quantity must be a number";
    else if (Number(qs) < 0) e.quantity = "Quantity can’t be negative";
    else if (!Number.isInteger(Number(qs)))
      e.quantity = "Quantity must be a whole number";
    else quantity = Number(qs);
    const ps = String(raw.price ?? "")
      .trim()
      .replace(/[₦,\s]/g, "");
    let priceKobo = NaN;
    if (ps === "") e.price = "Enter the price per unit";
    else if (!/^\d+(\.\d{1,2})?$/.test(ps))
      e.price = /^-/.test(ps)
        ? "Price can’t be negative"
        : "Price must be a number";
    else priceKobo = Math.round(Number(ps) * 100);
    if (Object.keys(e).length) return { errors: e };
    return {
      errors: null,
      item: {
        generic,
        brand: (raw.brand || "").trim(),
        strength,
        form,
        nafdac,
        expiry,
        quantity,
        priceKobo,
      },
    };
  }

  /* ---------- derived data ---------- */
  function counts() {
    const c = {
      all: state.items.length,
      in_stock: 0,
      low_stock: 0,
      out: 0,
      stale: 0,
    };
    state.items.forEach((it) => {
      const s = statusOf(it);
      if (s === "in_stock") c.in_stock++;
      else if (s === "low_stock") c.low_stock++;
      else c.out++;
      if (s !== "expired" && isStale(it)) c.stale++;
    });
    return c;
  }
  function visible() {
    const q = state.q.trim().toLowerCase();
    return state.items.filter((it) => {
      const s = statusOf(it);
      if (state.filter === "in_stock" && s !== "in_stock") return false;
      if (state.filter === "low_stock" && s !== "low_stock") return false;
      if (state.filter === "out" && s !== "out_of_stock" && s !== "expired")
        return false;
      if (state.filter === "stale" && !(s !== "expired" && isStale(it)))
        return false;
      return !q || (it.generic + " " + it.brand).toLowerCase().includes(q);
    });
  }

  /* ---------- render ---------- */
  function renderStats() {
    const c = counts();
    const tile = (label, n, cls = "") =>
      `<div class="stat ${cls}"><span>${label}</span><strong>${n}</strong></div>`;
    $("#stats").innerHTML =
      tile("Medicines listed", c.all) +
      tile("Available now", c.in_stock + c.low_stock) +
      tile("Low stock", c.low_stock, c.low_stock ? "low" : "") +
      tile("Need confirming", c.stale, c.stale ? "low" : "");
    const defs = [
      ["all", "All", c.all],
      ["in_stock", "In stock", c.in_stock],
      ["low_stock", "Low stock", c.low_stock],
      ["out", "Out of stock", c.out],
      ["stale", "Needs confirming", c.stale],
    ];
    $("#filters").innerHTML = defs
      .map(
        ([k, l, n]) =>
          `<button class="chip" type="button" data-filter="${k}" aria-pressed="${state.filter === k}">${l} · ${n}</button>`,
      )
      .join("");
  }

  function gauge(it) {
    const stale = isStale(it);
    const on = stale
      ? 1
      : Math.max(1, Math.ceil(5 * (1 - ageHours(it) / STALE_HOURS)));
    return `<span class="gauge ${stale ? "stale" : ""}" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= on ? "on" : ""}"></i>`).join("")}</span>`;
  }

  function rowHtml(it) {
    const st = statusOf(it),
      stale = isStale(it) && st !== "expired";
    const fresh =
      "Verified " +
      timeAgo(it.confirmedAt).replace("just now", "just now") +
      (stale ? ", call to confirm" : "");
    return `<tr data-id="${esc(it.id)}">
      <td class="med"><strong>${esc(it.generic)}${it.brand ? ` <span style="font-weight:400">(${esc(it.brand)})</span>` : ""}</strong>
        <span>${esc(it.strength)} ${esc(it.form.toLowerCase())} · NAFDAC ${esc(it.nafdac)}</span><span class="unsaved" hidden>Unsaved changes</span></td>
      <td><label class="sr-only" for="q-${esc(it.id)}">Quantity of ${esc(it.generic)}</label>
        <input class="cell-input" id="q-${esc(it.id)}" data-f="quantity" inputmode="numeric" value="${it.quantity}"></td>
      <td><span class="prefix"><i>₦</i><label class="sr-only" for="p-${esc(it.id)}">Price per unit of ${esc(it.generic)}</label>
        <input class="cell-input" id="p-${esc(it.id)}" data-f="price" inputmode="decimal" value="${it.priceKobo / 100}" style="width:110px"></span></td>
      <td><span class="pill ${st}">${STATUS_TEXT[st]}</span></td>
      <td class="fresh ${stale ? "stale" : ""}">${st === "expired" ? "Hidden from hospitals" : gauge(it) + esc(fresh)}</td>
      <td class="acts">${actions(false)}</td></tr>`;
  }
  const actions = (editing) =>
    editing
      ? `<div class="row-actions"><button class="btn sm" data-act="save" type="button">Save</button><button class="btn secondary sm" data-act="cancel" type="button">Cancel</button></div>`
      : `<div class="row-actions"><button class="link-btn" data-act="edit" type="button">Edit</button><button class="link-btn bad" data-act="remove" type="button">Remove</button></div>`;

  function renderTable() {
    renderStats();
    const list = visible(),
      pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    state.page = Math.min(state.page, pages);
    const slice = list.slice(
      (state.page - 1) * PAGE_SIZE,
      state.page * PAGE_SIZE,
    );
    state.dirty = {};
    const area = $("#tableArea");

    if (!state.items.length) {
      area.innerHTML = `<div class="empty-state"><span class="status-icon approved">${icons.upload(24)}</span><h2>No medicines listed yet</h2>
        <p>Add your first medicine, or upload a CSV to list many at once. Hospitals can’t find you until you do.</p>
        <div class="btn-row" style="justify-content:center"><button class="btn secondary" data-empty="csv" type="button">Upload CSV</button><button class="btn" data-empty="add" type="button">Add medicine</button></div></div>`;
      return;
    }
    if (!list.length) {
      area.innerHTML = `<div class="empty-state"><h2>No medicines match</h2><p>Try a different name, or clear the filter.</p>
        <button class="btn secondary sm" data-empty="clear" type="button">Clear search and filter</button></div>`;
      return;
    }
    const from = (state.page - 1) * PAGE_SIZE + 1;
    const pager =
      pages > 1
        ? `<div class="pager" role="navigation" aria-label="Pages">
        <button type="button" data-page="${state.page - 1}" ${state.page === 1 ? "disabled" : ""} aria-label="Previous page">‹</button>
        ${Array.from({ length: pages }, (_, i) => `<button type="button" data-page="${i + 1}" ${i + 1 === state.page ? 'aria-current="page"' : ""}>${i + 1}</button>`).join("")}
        <button type="button" data-page="${state.page + 1}" ${state.page === pages ? "disabled" : ""} aria-label="Next page">›</button></div>`
        : "";
    area.innerHTML = `<div class="tbl-wrap"><table class="tbl">
      <thead><tr><th scope="col">Medicine</th><th scope="col">Quantity</th><th scope="col">Price per unit</th><th scope="col">Status</th><th scope="col">Last confirmed</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
      <tbody>${slice.map(rowHtml).join("")}</tbody></table></div>
      <div class="tbl-foot"><span>Showing ${from}–${from + slice.length - 1} of ${list.length} medicine${list.length === 1 ? "" : "s"}</span>${pager}</div>`;
  }

  /* ---------- inline editing ---------- */
  function setRowEditing(tr, on) {
    tr.classList.toggle("editing", on);
    tr.classList.toggle("tr-edit", on);
    tr.querySelector(".unsaved").hidden = !on;
    tr.querySelector(".acts").innerHTML = actions(on);
  }
  function originalOf(tr) {
    return state.items.find((x) => x.id === tr.dataset.id);
  }
  function resetRow(tr) {
    const it = originalOf(tr);
    tr.querySelector('[data-f="quantity"]').value = it.quantity;
    tr.querySelector('[data-f="price"]').value = it.priceKobo / 100;
    $$(".cell-input", tr).forEach((i) => i.removeAttribute("aria-invalid"));
    delete state.dirty[it.id];
    setRowEditing(tr, false);
  }
  async function saveRow(tr) {
    const it = originalOf(tr),
      q = tr.querySelector('[data-f="quantity"]'),
      p = tr.querySelector('[data-f="price"]');
    const v = validateItem({
      ...it,
      expiry: it.expiry,
      quantity: q.value,
      price: p.value,
    });
    const bad = v.errors && (v.errors.quantity || v.errors.price);
    q.setAttribute("aria-invalid", String(!!(v.errors && v.errors.quantity)));
    p.setAttribute("aria-invalid", String(!!(v.errors && v.errors.price)));
    if (bad) {
      toast(v.errors.quantity || v.errors.price);
      (v.errors.quantity ? q : p).focus();
      return;
    }
    // an expired batch can still have its numbers corrected, so only look at the two edited fields
    const qty = Number(String(q.value).replace(/,/g, "")),
      kobo = Math.round(Number(String(p.value).replace(/[₦,\s]/g, "")) * 100);
    try {
      const updated = await MV.store.stock.update(state.session.orgId, it.id, {
        quantity: qty,
        priceKobo: kobo,
      });
      Object.assign(it, updated);
      toast(it.generic + " updated and confirmed as current");
      renderTable();
    } catch (err) {
      toast(err.message || "Couldn’t save. Please try again.");
    }
  }

  /* ---------- add medicine ---------- */
  const FIELD_IDS = {
    generic: "f-generic",
    brand: "f-brand",
    strength: "f-strength",
    form: "f-form",
    nafdac: "f-nafdac",
    expiry: "f-expiry",
    quantity: "f-quantity",
    price: "f-price",
  };
  function showAddErrors(errors) {
    Object.entries(FIELD_IDS).forEach(([k, id]) => {
      const input = $("#" + id),
        err = input.parentElement.querySelector(".error"),
        msg = errors && errors[k];
      input.setAttribute("aria-invalid", msg ? "true" : "false");
      err.textContent = msg || "";
      err.hidden = !msg;
    });
  }
  function openAdd() {
    $("#addForm").reset();
    $("#f-form").innerHTML =
      `<option value="">Choose form</option>` +
      FORMS.map((f) => `<option>${f}</option>`).join("");

    showAddErrors(null);
    $("#addDlg").showModal();
    $("#f-generic").focus();
  }
  async function submitAdd(e) {
    e.preventDefault();
    const raw = Object.fromEntries(
      Object.keys(FIELD_IDS).map((k) => [k, $("#" + FIELD_IDS[k]).value]),
    );
    const v = validateItem(raw);
    showAddErrors(v.errors);
    if (v.errors) {
      $(
        "#" + FIELD_IDS[Object.keys(FIELD_IDS).find((k) => v.errors[k])],
      ).focus();
      return;
    }
    const btn = $("#saveAdd");
    btn.classList.add("loading");
    try {
      await MV.store.stock.add(state.session.orgId, v.item);
      state.items = await MV.store.stock.list(state.session.orgId);
      renderTable();
      toast(v.item.generic + " listed");
      if ($("#another").checked) {
        const keep = $("#another").checked;
        $("#addForm").reset();
        $("#another").checked = keep;
        showAddErrors(null);
        $("#f-generic").focus();
      } else $("#addDlg").close();
    } catch (err) {
      toast(err.message || "Couldn’t save. Please try again.");
    }
    btn.classList.remove("loading");
  }

  /* ---------- CSV ---------- */
  function parseCsv(text) {
    text = text.replace(/^﻿/, "");
    const rows = [];
    let row = [],
      cur = "",
      q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') {
          if (text[i + 1] === '"') {
            cur += '"';
            i++;
          } else q = false;
        } else cur += c;
      } else if (c === '"') q = true;
      else if (c === ",") {
        row.push(cur);
        cur = "";
      } else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(cur);
        cur = "";
        if (row.some((x) => x.trim() !== "")) rows.push(row);
        row = [];
      } else cur += c;
    }
    row.push(cur);
    if (row.some((x) => x.trim() !== "")) rows.push(row);
    return rows;
  }
  function downloadTemplate() {
    const csv = CSV_HEADERS.join(",") + "\n" + CSV_EXAMPLE.join(",") + "\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "medvault-stock-template.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function handleFile(file) {
    if (!file) return;
    if (!/\.csv$/i.test(file.name) && file.type !== "text/csv") {
      toast("Choose a .csv file. In Excel, use Save As → CSV.");
      return;
    }
    if (file.size > MAX_CSV_BYTES) {
      toast(
        "That file is larger than " +
          MAX_CSV_BYTES / 1e6 +
          " MB. Split it into smaller files.",
      );
      return;
    }
    const rows = parseCsv(await file.text());
    const head = (rows[0] || []).map((h) =>
      h
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, "_"),
    );
    const missing = CSV_REQUIRED.filter((h) => !head.includes(h));
    const csv = { file, missing, results: [], total: 0 };
    if (!missing.length) {
      const body = rows.slice(1);
      csv.total = body.length;
      if (body.length > MAX_CSV_ROWS) {
        toast(
          "That file has more than " +
            MAX_CSV_ROWS +
            " rows. Split it into smaller files.",
        );
        return;
      }
      const col = (n) => head.indexOf(n);
      body.forEach((r, i) => {
        const get = (n) => (col(n) >= 0 ? (r[col(n)] ?? "") : "");
        const v = validateItem({
          generic: get("generic_name"),
          brand: get("brand_name"),
          strength: get("strength"),
          form: get("form"),
          nafdac: get("nafdac_number"),
          expiry: get("expiry_date"),
          quantity: get("quantity"),
          price: get("price_naira"),
        });
        const row = { n: i + 2 };
        if (v.errors) {
          row.error = Object.values(v.errors)[0];
          row.raw = {
            generic: get("generic_name"),
            strength: get("strength"),
            form: get("form"),
            quantity: get("quantity"),
            price: get("price_naira"),
          };
        } else {
          row.item = v.item;
          row.updates = state.items.some((x) =>
            MV.store.stock.sameMedicine(x, v.item),
          );
        }
        csv.results.push(row);
      });
      // later rows for the same medicine inside the file win; flag earlier ones
      const seen = new Map();
      csv.results.forEach((r) => {
        if (!r.item) return;
        const k = [r.item.nafdac, r.item.strength, r.item.form]
          .join("|")
          .toLowerCase();
        if (seen.has(k)) {
          seen.get(k).error = "Repeated further down this file";
          delete seen.get(k).item;
        }
        seen.set(k, r);
      });
    }
    state.csv = csv;
    renderCsv();
    if (!$("#csvDlg").open) $("#csvDlg").showModal();
  }

  function renderCsv() {
    const c = state.csv,
      body = $("#csvBody"),
      btn = $("#importBtn");
    const fileBar = `<div class="filebar"><span class="doc-icon">${icons.file(18)}</span>
      <span class="doc-text"><strong>${esc(c.file.name)}</strong><span>${c.total} row${c.total === 1 ? "" : "s"} · ${fileSize(c.file.size)}</span></span>
      <button class="link-btn" type="button" data-csv="template">Download template</button><button class="link-btn" type="button" data-csv="replace">Replace file</button></div>`;
    if (c.missing.length) {
      body.innerHTML =
        fileBar +
        `<div class="note bad"><strong>This file is missing columns</strong><p>Add: ${c.missing.map(esc).join(", ")}. The first row must be the column names. Download the template to see the layout.</p></div>`;
      btn.disabled = true;
      btn.textContent = "Import";
      return;
    }
    const ready = c.results.filter((r) => r.item && !r.updates).length,
      upd = c.results.filter((r) => r.item && r.updates).length,
      bad = c.results.filter((r) => r.error).length;
    const shown = c.results.slice(0, 100);
    const line = (r) =>
      r.item
        ? `<tr><td>${r.n}</td><td>${esc(r.item.generic)}</td><td>${esc(r.item.strength)} ${esc(r.item.form.toLowerCase())}</td><td class="num">${r.item.quantity}</td><td class="num">${naira(r.item.priceKobo)}</td><td class="${r.updates ? "res-upd" : "res-ok"}">${r.updates ? "Updates existing" : "Ready"}</td></tr>`
        : `<tr><td>${r.n}</td><td>${esc(r.raw.generic) || "—"}</td><td>${esc((r.raw.strength + " " + r.raw.form).trim()) || "—"}</td><td class="num">${esc(r.raw.quantity) || "—"}</td><td class="num">${esc(r.raw.price) || "—"}</td><td class="res-bad">${esc(r.error)}</td></tr>`;
    body.innerHTML =
      fileBar +
      `<div class="tiles">
        <div class="tile ok"><strong>${ready}</strong><span>New medicines</span></div>
        <div class="tile upd"><strong>${upd}</strong><span>Update existing listings</span></div>
        <div class="tile bad"><strong>${bad}</strong><span>Need fixing</span></div></div>
      ${
        c.results.length
          ? `<div class="prev"><table class="tbl"><thead><tr><th>Row</th><th>Medicine</th><th>Strength and form</th><th class="num">Qty</th><th class="num">Price (₦)</th><th>Result</th></tr></thead><tbody>${shown.map(line).join("")}</tbody></table></div>
      ${c.results.length > shown.length ? `<p class="muted" style="margin:0;font-size:14px">+ ${c.results.length - shown.length} more rows</p>` : ""}`
          : `<div class="note bad"><strong>No data rows found</strong><p>Add medicines under the column names, one per row.</p></div>`
      }`;
    const n = ready + upd;
    btn.disabled = n === 0;
    btn.textContent = n ? `Import ${n} row${n === 1 ? "" : "s"}` : "Import";
  }

  async function runImport() {
    const rows = state.csv.results.filter((r) => r.item).map((r) => r.item);
    const btn = $("#importBtn");
    btn.classList.add("loading");
    try {
      const res = await MV.store.stock.importRows(state.session.orgId, rows);
      state.items = await MV.store.stock.list(state.session.orgId);
      $("#csvDlg").close();
      renderTable();
      toast(`${res.added} added, ${res.updated} updated`);
    } catch (err) {
      toast(err.message || "Import failed. Nothing was changed.");
    }
    btn.classList.remove("loading");
  }

  /* ---------- wire up ---------- */
  document.addEventListener("DOMContentLoaded", async () => {
    const s = (state.session = MV.auth.require(["pharmacy"]));
    if (!s) return;
    $("#orgName").textContent = s.orgName;
    $("#avatar").textContent = initials(s.name);
    $("#verified").innerHTML = icons.check(14) + "Verified";
    document.title = "Your stock – " + s.orgName + " – MedVault";

    try {
      state.items = await MV.store.stock.list(s.orgId);
    } catch (err) {
      $("#tableArea").innerHTML =
        `<div class="empty-state"><h2>We couldn’t load your stock</h2><p>${esc(err.message)}</p></div>`;
      return;
    }
    renderTable();

    $("#logout").addEventListener("click", async () => {
      await MV.auth.logout();
      location.href = "login.html?out=1";
    });
    $$("[data-soon]").forEach((b) =>
      b.addEventListener("click", () =>
        toast(b.dataset.soon + " comes in the next build stage."),
      ),
    );

    $("#search").addEventListener("input", (e) => {
      state.q = e.target.value;
      state.page = 1;
      renderTable();
    });
    $("#filters").addEventListener("click", (e) => {
      const b = e.target.closest("[data-filter]");
      if (!b) return;
      state.filter = b.dataset.filter;
      state.page = 1;
      renderTable();
    });
    $("#confirmAll").addEventListener("click", async () => {
      if (!state.items.length) {
        toast("Nothing to confirm yet");
        return;
      }
      try {
        const r = await MV.store.stock.confirmAll(s.orgId);
        state.items = await MV.store.stock.list(s.orgId);
        renderTable();
        toast(
          (r.confirmed ?? state.items.length) +
            " listings confirmed as current",
        );
      } catch (err) {
        toast(err.message);
      }
    });

    const area = $("#tableArea");
    area.addEventListener("input", (e) => {
      const inp = e.target.closest(".cell-input");
      if (!inp) return;
      const tr = inp.closest("tr"),
        it = originalOf(tr);
      inp.removeAttribute("aria-invalid");
      const changed =
        tr.querySelector('[data-f="quantity"]').value.trim() !==
          String(it.quantity) ||
        tr.querySelector('[data-f="price"]').value.trim() !==
          String(it.priceKobo / 100);
      if (changed && !state.dirty[it.id]) {
        state.dirty[it.id] = true;
        setRowEditing(tr, true);
      } else if (!changed && state.dirty[it.id]) {
        delete state.dirty[it.id];
        setRowEditing(tr, false);
      }
    });
    area.addEventListener("keydown", (e) => {
      const inp = e.target.closest(".cell-input");
      if (!inp) return;
      const tr = inp.closest("tr");
      if (e.key === "Enter" && state.dirty[tr.dataset.id]) {
        e.preventDefault();
        saveRow(tr);
      }
      if (e.key === "Escape" && state.dirty[tr.dataset.id]) resetRow(tr);
    });
    area.addEventListener("click", (e) => {
      const pg = e.target.closest("[data-page]");
      if (pg) {
        state.page = Number(pg.dataset.page);
        renderTable();
        $("#search").scrollIntoView({ block: "center" });
        return;
      }
      const em = e.target.closest("[data-empty]");
      if (em) {
        if (em.dataset.empty === "add") openAdd();
        else if (em.dataset.empty === "csv") $("#csvFile").click();
        else {
          state.q = "";
          state.filter = "all";
          $("#search").value = "";
          renderTable();
        }
        return;
      }
      const b = e.target.closest("[data-act]");
      if (!b) return;
      const tr = b.closest("tr"),
        it = originalOf(tr);
      if (b.dataset.act === "edit")
        tr.querySelector('[data-f="quantity"]').select();
      if (b.dataset.act === "save") saveRow(tr);
      if (b.dataset.act === "cancel") resetRow(tr);
      if (b.dataset.act === "remove") {
        state.removeId = it.id;
        $("#rmText").textContent =
          `${it.generic} ${it.strength} will no longer show to hospitals.`;
        $("#rmDlg").showModal();
      }
    });
    $("#rmConfirm").addEventListener("click", async () => {
      try {
        await MV.store.stock.remove(s.orgId, state.removeId);
        state.items = state.items.filter((x) => x.id !== state.removeId);
        $("#rmDlg").close();
        renderTable();
        toast("Medicine removed");
      } catch (err) {
        toast(err.message);
      }
    });

    $("#addBtn").addEventListener("click", openAdd);
    $("#addForm").addEventListener("submit", submitAdd);
    $("#uploadBtn").addEventListener("click", () => $("#csvFile").click());
    $("#csvFile").addEventListener("change", (e) => {
      handleFile(e.target.files[0]);
      e.target.value = "";
    });
    $("#csvBody").addEventListener("click", (e) => {
      const b = e.target.closest("[data-csv]");
      if (!b) return;
      if (b.dataset.csv === "template") downloadTemplate();
      else $("#csvFile").click();
    });
    $("#importBtn").addEventListener("click", runImport);
    $$("dialog").forEach((d) => {
      d.addEventListener("click", (e) => {
        if (e.target === d || e.target.closest("[data-close]")) d.close();
      });
    });
  });
})();
