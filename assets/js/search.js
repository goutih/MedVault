/* =========================================================
   MedVault – public medicine search, basket and reservation
   Anyone can search and fill a basket. Logging in (as a hospital)
   is only asked for when the person presses "Reserve".
   Payment is out of scope: the patient pays at the pharmacy.
   ========================================================= */
(function () {
  const { $, $$, esc, toast, timeAgo, dateTime, icons } = MV.ui;

  const STALE_HOURS = MV.config.STALE_AFTER_HOURS || 6,
    LOW_AT = MV.config.LOW_STOCK_AT || 10,
    PAGE_GROUPS = 6,
    BASKET_KEY = "mv:basket";
  const state = {
    session: null,
    listings: [],
    q: "",
    st: "",
    recent: false,
    sort: "fresh",
    shown: PAGE_GROUPS,
    basket: [],
  };

  /* ---------- helpers ---------- */
  const naira = (kobo) =>
    "₦" + (kobo / 100).toLocaleString("en-NG", { maximumFractionDigits: 2 });
  const ageH = (l) => (Date.now() - new Date(l.confirmedAt)) / 3600e3;
  const isStale = (l) => ageH(l) > STALE_HOURS;
  const groupKey = (l) =>
    [l.generic, l.nafdac, l.strength, l.form].join("|").toLowerCase();
  const formatCode = (c) =>
    /^MV-/.test(c) ? c : c.slice(0, 3) + "-" + c.slice(3);
  const isHospital = () => state.session && state.session.role === "hospital";
  const lineText = (l) =>
    `${l.generic}${l.brand ? " (" + l.brand + ")" : ""} ${l.strength} ${l.form.toLowerCase()}`;

  function loadBasket() {
    try {
      state.basket = JSON.parse(localStorage.getItem(BASKET_KEY)) || [];
    } catch (e) {
      state.basket = [];
    }
  }
  function saveBasket() {
    try {
      localStorage.setItem(BASKET_KEY, JSON.stringify(state.basket));
    } catch (e) {}
    const n = state.basket.reduce((s, b) => s + b.quantity, 0);
    $("#basketCount").textContent = n;
    $("#basketCount").hidden = !n;
    $("#basketBtn").setAttribute(
      "aria-label",
      "Basket, " + n + " item" + (n === 1 ? "" : "s"),
    );
  }
  function closeAll() {
    $$("dialog[open]").forEach((d) => d.close());
  }

  /* ---------- results ---------- */
  function gauge(l) {
    const stale = isStale(l),
      on = stale ? 1 : Math.max(1, Math.ceil(5 * (1 - ageH(l) / STALE_HOURS)));
    return `<span class="gauge ${stale ? "stale" : ""}" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= on ? "on" : ""}"></i>`).join("")}</span>`;
  }
  function listingHtml(l) {
    const low = l.quantity <= LOW_AT,
      stale = isStale(l);
    const where = [l.pharmacy.address, l.pharmacy.lga, l.pharmacy.state]
      .filter(Boolean)
      .join(", ");
    return `<div class="listing" data-key="${esc(l.key)}">
      <div class="l-ph"><strong>${esc(l.pharmacy.name)} <span class="v">${icons.check(13)} Verified</span></strong>
        <span>${esc(where)} · <a href="tel:${esc(l.pharmacy.phone.replace(/\s/g, ""))}">${esc(l.pharmacy.phone)}</a></span></div>
      <div class="l-price"><strong>${naira(l.priceKobo)}</strong><span>per unit</span></div>
      <div class="l-stock"><span class="pill ${low ? "low_stock" : "in_stock"}">${low ? "Low stock" : "In stock"}</span><span class="muted">${l.quantity} available</span></div>
      <div class="l-fresh ${stale ? "stale" : ""}">${gauge(l)}${stale ? "Call to confirm · " : ""}Verified ${esc(timeAgo(l.confirmedAt))}</div>
      <div class="l-act"><label class="sr-only" for="qty-${esc(l.key)}">Quantity</label>
        <input class="input" id="qty-${esc(l.key)}" type="number" min="1" max="${l.quantity}" value="1" inputmode="numeric">
        <button class="btn sm" type="button" data-add="${esc(l.key)}">Add to basket</button></div>
    </div>`;
  }
  function renderResults() {
    const order = {
      fresh: (a, b) => new Date(b.confirmedAt) - new Date(a.confirmedAt),
      price: (a, b) => a.priceKobo - b.priceKobo,
      qty: (a, b) => b.quantity - a.quantity,
    }[state.sort];
    const groups = new Map();
    state.listings.forEach((l) => {
      const k = groupKey(l);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(l);
    });
    const list = [...groups.values()].sort((a, b) =>
      a[0].generic.localeCompare(b[0].generic),
    );
    const pharmacies = new Set(state.listings.map((l) => l.orgId)).size;
    const box = $("#results");

    if (!list.length) {
      $("#count").textContent = "";
      box.innerHTML = `<div class="empty-res"><h2>No pharmacy has this in stock right now</h2>
        <p>${state.q ? `Nothing matched “${esc(state.q)}”. ` : ""}Try the generic name, check the spelling, or search all states.${state.recent ? " You can also turn off “confirmed in the last 6 hours only”." : ""}</p>
        <button class="btn secondary sm" type="button" id="clearBtn">Clear search and filters</button></div>`;
      return;
    }
    $("#count").textContent =
      `${state.listings.length} listing${state.listings.length === 1 ? "" : "s"} from ${pharmacies} ${pharmacies === 1 ? "pharmacy" : "pharmacies"}${state.q ? " for “" + state.q + "”" : ""}`;
    box.innerHTML =
      list
        .slice(0, state.shown)
        .map((g) => {
          const h = g[0];
          return `<article class="group" aria-label="${esc(lineText(h))}"><div class="group-head">
        <h2>${esc(h.generic)}${h.brand ? ` <span class="muted" style="font-weight:400">(${esc(h.brand)})</span>` : ""} · ${esc(h.strength)} ${esc(h.form.toLowerCase())}</h2>
        <span>${h.nafdac ? "NAFDAC " + esc(h.nafdac) + " · " : ""}${g.length} pharmac${g.length === 1 ? "y" : "ies"}</span></div>
        ${g.sort(order).map(listingHtml).join("")}</article>`;
        })
        .join("") +
      (list.length > state.shown
        ? `<button class="btn secondary more" type="button" id="moreBtn">Show more medicines (${list.length - state.shown} more)</button>`
        : "");
  }

  async function runSearch(focus) {
    try {
      state.listings = await MV.store.market.search({
        q: state.q,
        state: state.st,
        recent: state.recent,
      });
    } catch (err) {
      if (err.soft) {
        $("#count").textContent = "";
        $("#results").innerHTML =
          `<div class="empty-res"><h2>Search for a medicine</h2><p>${esc(err.message)}</p></div>`;
        return;
      }
      if (err.status === 401) {
        $("#count").textContent = "";
        $("#results").innerHTML =
          `<div class="empty-res"><h2>Log in to search</h2><p>Searching live pharmacy stock needs a hospital account.</p><a class="btn sm" href="login.html?next=search.html">Log in</a></div>`;
        return;
      }
      $("#results").innerHTML =
        `<div class="empty-res"><h2>We couldn’t load the results</h2><p>${esc(err.message)}</p><button class="btn secondary sm" type="button" id="retryBtn">Try again</button></div>`;
      return;
    }
    state.shown = PAGE_GROUPS;
    renderResults();
    if (focus) $("#results").focus({ preventScroll: false });
  }

  /* ---------- basket ---------- */
  function addToBasket(key) {
    const l = state.listings.find((x) => x.key === key);
    if (!l) return;
    const input = $(`[data-key="${CSS.escape(key)}"] input`);
    let qty = Math.floor(Number(input.value));
    if (!qty || qty < 1) {
      toast("Enter how many you need");
      input.focus();
      return;
    }
    const have = state.basket.find((b) => b.key === key),
      total = (have ? have.quantity : 0) + qty;
    if (total > l.quantity) {
      toast(`Only ${l.quantity} available at ${l.pharmacy.name}`);
      return;
    }
    if (have) have.quantity = total;
    else
      state.basket.push({
        key,
        orgId: l.orgId,
        itemId: l.itemId,
        quantity: qty,
      });
    saveBasket();
    input.value = 1;
    toast(`Added ${qty} × ${l.generic} from ${l.pharmacy.name}`);
  }

  async function renderBasket() {
    const body = $("#basketBody");
    if (!state.basket.length) {
      body.innerHTML = `<div class="empty-res" style="border:0;padding:24px"><h2>Your basket is empty</h2><p>Search for a medicine and press “Add to basket”. You can fill your basket without logging in.</p></div>`;
      return;
    }
    let found = [];
    try {
      found = await MV.store.market.byKeys(state.basket.map((b) => b.key));
    } catch (e) {
      body.innerHTML = `<p class="error">We couldn’t load your basket. Try again.</p>`;
      return;
    }
    const byOrg = new Map();
    state.basket.forEach((b) => {
      if (!byOrg.has(b.orgId)) byOrg.set(b.orgId, []);
      byOrg.get(b.orgId).push(b);
    });
    body.innerHTML = [...byOrg.entries()]
      .map(([orgId, lines]) => {
        const first = found.find((f) => f.orgId === orgId),
          pname = first ? first.pharmacy.name : "Pharmacy";
        let total = 0,
          ok = true;
        const rows = lines
          .map((b) => {
            const l = found.find((f) => f.key === b.key);
            if (!l) {
              ok = false;
              return `<div class="b-line"><span>This medicine is no longer available.</span><span></span><span></span><button class="link-btn bad" data-rm="${esc(b.key)}" type="button">Remove</button></div>`;
            }
            const over = b.quantity > l.quantity;
            if (over) ok = false;
            total += l.priceKobo * b.quantity;
            return `<div class="b-line"><span>${esc(lineText(l))}<br><span class="muted" style="font-size:13px">${naira(l.priceKobo)} each</span></span>
          <label class="sr-only" for="bq-${esc(b.key)}">Quantity</label><input class="input" id="bq-${esc(b.key)}" data-bq="${esc(b.key)}" type="number" min="1" max="${l.quantity}" value="${b.quantity}">
          <strong>${naira(l.priceKobo * b.quantity)}</strong><button class="link-btn bad" data-rm="${esc(b.key)}" type="button">Remove</button>
          ${over ? `<span class="warn-t">Only ${l.quantity} left. Lower the quantity to continue.</span>` : ""}</div>`;
          })
          .join("");
        return `<div class="b-group"><div class="b-head"><strong>${esc(pname)}</strong><span>${first ? esc([first.pharmacy.lga, first.pharmacy.state].join(", ")) : ""}</span></div>${rows}
        <div class="b-foot"><span>Estimated total <strong>${naira(total)}</strong><br><span class="muted" style="font-size:13px">Paid at the pharmacy when you collect</span></span>
        <button class="btn" type="button" data-reserve="${esc(orgId)}" ${ok ? "" : "disabled"}>Reserve at ${esc(pname)}</button></div></div>`;
      })
      .join("");
  }
  async function openBasket() {
    await renderBasket();
    if (!$("#basketDlg").open) $("#basketDlg").showModal();
  }

  /* ---------- checkout: this is where login is required ---------- */
  function startReserve(orgId) {
    state.reserveOrg = orgId;
    const s = (state.session = MV.auth.current());
    if (isHospital()) {
      openCheckout(orgId);
      return;
    }
    const gate = $("#gateDlg"),
      act = $("#gateActions");
    if (!s) {
      $("#gateTitle").textContent = "Log in to reserve";
      $("#gateText").textContent =
        "Browsing is free. To reserve for pickup we need to know which hospital you are from. Your basket will still be here after you log in.";
      act.innerHTML = `<button class="btn secondary" type="button" data-close>Keep browsing</button><a class="btn secondary" href="registration.html#hospital">Register hospital</a><button class="btn" type="button" id="gateLogin">Log in</button>`;
      $("#gateLogin").addEventListener("click", () => {
        try {
          sessionStorage.setItem("mv:resume", "basket");
        } catch (e) {}
        location.href = "login.html?next=search.html";
      });
    } else {
      $("#gateTitle").textContent = "Hospital accounts only";
      $("#gateText").textContent =
        `You are signed in as a ${s.role === "admin" ? "MedVault admin" : "pharmacy"}. Only hospital accounts can reserve medicines. Log out and sign in with a hospital account to continue.`;
      act.innerHTML = `<button class="btn secondary" type="button" data-close>Close</button><button class="btn" type="button" id="gateOut">Log out</button>`;
      $("#gateOut").addEventListener("click", async () => {
        await MV.auth.logout();
        try {
          sessionStorage.setItem("mv:resume", "basket");
        } catch (e) {}
        location.href = "login.html?next=search.html";
      });
    }
    $("#basketDlg").close();
    gate.showModal();
  }

  async function openCheckout(orgId) {
    const lines = state.basket.filter((b) => b.orgId === orgId);
    const found = await MV.store.market.byKeys(lines.map((b) => b.key));
    const items = lines
      .map((b) => ({ b, l: found.find((f) => f.key === b.key) }))
      .filter((x) => x.l);
    if (!items.length) {
      toast("Those medicines are no longer available");
      renderBasket();
      return;
    }
    const total = items.reduce(
        (s, { b, l }) => s + l.priceKobo * b.quantity,
        0,
      ),
      ph = items[0].l.pharmacy;
    $("#coBody").innerHTML = `<form id="coForm" novalidate>
      <div class="dlg-head"><div><h2 id="coTitle">Reserve for pickup</h2><p>${esc(ph.name)}, ${esc([ph.lga, ph.state].join(", "))}</p></div>
        <button class="icon-btn" type="button" data-close aria-label="Close"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
      <div class="dlg-body">
        <div class="stack" style="gap:6px">${items.map(({ b, l }) => `<div class="row-center" style="justify-content:space-between;gap:12px;font-size:14.5px"><span>${b.quantity} × ${esc(lineText(l))}</span><strong>${naira(l.priceKobo * b.quantity)}</strong></div>`).join("")}
          <div class="row-center" style="justify-content:space-between;border-top:1px solid var(--line);padding-top:8px"><span>Estimated total, paid at the pharmacy</span><strong>${naira(total)}</strong></div></div>
        <div class="grid">
          <div class="field"><label for="pName">Patient’s full name</label><input class="input" id="pName" autocomplete="off"><span class="error" hidden></span></div>
          <div class="field"><label for="pPhone">Patient’s phone number</label><input class="input" id="pPhone" type="tel" placeholder="0803 000 0000" autocomplete="off"><span class="error" hidden></span></div>
          <div class="field full"><label for="pPin">Choose a PIN (4 to 6 digits)</label>
            <div class="pw"><input class="input" id="pPin" type="password" inputmode="numeric" maxlength="6" autocomplete="off"><button type="button" id="pinShow">Show</button></div>
            <span class="hint">The patient keeps this PIN private and gives it, with the pickup code and photo ID, at the pharmacy.</span><span class="error" hidden></span></div>
        </div>
        <label class="check"><input type="checkbox" id="pConsent"> <span>The patient agrees to share their name and phone number with this pharmacy for pickup, as required by the Nigeria Data Protection Act.</span></label>
        <span class="error" id="pConsentErr" hidden>Confirm the patient’s consent to continue</span>
      </div>
      <div class="dlg-foot"><span class="muted" style="font-size:13px">Held for ${MV.config.HOLD_HOURS} hours, then released.</span>
        <div class="btn-row"><button class="btn secondary" type="button" data-close>Cancel</button><button class="btn" type="submit" id="coSubmit">Reserve</button></div></div></form>`;
    $("#basketDlg").close();
    $("#gateDlg").close();
    $("#coDlg").showModal();
    $("#pName").focus();
    $("#pinShow").addEventListener("click", (e) => {
      const i = $("#pPin"),
        s = i.type === "password";
      i.type = s ? "text" : "password";
      e.currentTarget.textContent = s ? "Hide" : "Show";
    });
    $("#coForm").addEventListener("submit", (e) =>
      submitReserve(e, orgId, items),
    );
  }

  async function submitReserve(e, orgId, items) {
    e.preventDefault();
    const set = (id, msg) => {
      const f = $("#" + id),
        er = f.closest(".field").querySelector(".error");
      f.setAttribute("aria-invalid", msg ? "true" : "false");
      er.textContent = msg || "";
      er.hidden = !msg;
      return !msg;
    };
    const name = $("#pName").value.trim(),
      phone = $("#pPhone").value.trim(),
      pin = $("#pPin").value.trim();
    const ok = [
      set("pName", name.length < 2 ? "Enter the patient’s full name" : ""),
      set(
        "pPhone",
        !phone
          ? "Enter the patient’s phone number"
          : MV.ui.rules.phone(phone) === true
            ? ""
            : "Enter a Nigerian phone number, like 0803 000 0000",
      ),
      set("pPin", /^\d{4,6}$/.test(pin) ? "" : "Use 4 to 6 digits"),
    ];
    const consent = $("#pConsent").checked;
    $("#pConsentErr").hidden = consent;
    if (ok.includes(false) || !consent) {
      $(".input[aria-invalid=true]")?.focus();
      return;
    }
    const btn = $("#coSubmit");
    btn.classList.add("loading");
    btn.textContent = "Reserving…";
    try {
      const s = state.session;
      const hold = await MV.store.holds.create({
        pharmacyId: orgId,
        items: items.map(({ b }) => ({
          itemId: b.itemId,
          quantity: b.quantity,
        })),
        patient: { name, phone },
        pin,
        hospital: { orgId: s.orgId, name: s.orgName },
      });
      state.basket = state.basket.filter((b) => b.orgId !== orgId);
      saveBasket();
      showConfirmation(hold);
      runSearch(false);
    } catch (err) {
      toast(err.message || "We couldn’t reserve this. Please try again.");
      btn.classList.remove("loading");
      btn.textContent = "Reserve";
      runSearch(false);
    }
  }

  function showConfirmation(h) {
    const total = h.items.reduce((s, i) => s + i.priceKobo * i.quantity, 0);
    $("#coBody").innerHTML =
      `<div class="dlg-head"><div><h2 id="coTitle">Reserved</h2><p>${esc(h.pharmacy.name)} has been told. Status: Pending.</p></div></div>
      <div class="dlg-body">
        <div class="code-box"><span>Pickup code${h.codes && h.codes.length > 1 ? "s (one per medicine)" : ""}</span>${h.codes && h.codes.length > 1 ? h.items.map((i) => `<strong>${esc(formatCode(i.code))}</strong><span>${esc(i.generic)} ${esc(i.strength)}</span>`).join("") : `<strong>${esc(formatCode(h.code))}</strong>`}<span>Reference ${esc(h.id)}</span></div>
        <div class="note"><strong>Tell the patient</strong><p>Go to ${esc([h.pharmacy.name, h.pharmacy.address, h.pharmacy.lga].filter(Boolean).join(", "))}. Bring this code, your private PIN and a photo ID. You’ll get an SMS when the order is Ready. Call ${esc(h.pharmacy.phone)} if you have questions. ${h.expiresAt ? "Collect before " + esc(dateTime(h.expiresAt)) + "." : "Once the pharmacy accepts, you have " + MV.config.HOLD_HOURS + " hours to collect."}</p></div>
        <div class="stack" style="gap:4px;font-size:14.5px">${h.items.map((i) => `<div>${i.quantity} × ${esc(i.generic)} ${esc(i.strength)} ${esc(i.form.toLowerCase())}</div>`).join("")}<strong>Estimated total ${naira(total)}, paid at the pharmacy</strong></div>
      </div>
      <div class="dlg-foot"><span></span><button class="btn" type="button" data-close>Done</button></div>`;
  }

  async function openHolds() {
    const body = $("#holdsBody");
    body.innerHTML = `<p class="muted">Loading…</p>`;
    $("#holdsDlg").showModal();
    try {
      const holds = await MV.store.holds.mine(state.session.orgId);
      body.innerHTML = holds.length
        ? holds
            .map(
              (
                h,
              ) => `<div class="hold-row"><div class="top"><strong>${esc(formatCode(h.code))} · ${esc(h.pharmacy.name)}</strong><span class="pill ${esc(h.status)}">${esc(h.status[0].toUpperCase() + h.status.slice(1))}</span></div>
        <span>${h.items.map((i) => `${i.quantity} × ${esc(i.generic)} ${esc(i.strength)}`).join(", ")}</span>
        <span class="muted">Patient ${esc(h.patient.name)} · placed ${esc(timeAgo(h.createdAt))} · ${h.expiresAt && (h.status === "pending" || h.status === "ready") ? "collect before " + esc(dateTime(h.expiresAt)) : esc(h.status === "pending" ? "waiting for the pharmacy" : h.status)}</span></div>`,
            )
            .join("")
        : `<div class="empty-res" style="border:0"><h2>No reservations yet</h2><p>Reserve a medicine from the search results and it will show here.</p></div>`;
    } catch (err) {
      body.innerHTML = `<p class="error">${esc(err.message)}</p>`;
    }
  }

  /* ---------- nav and wiring ---------- */
  function renderNav() {
    const s = (state.session = MV.auth.current()),
      box = $("#navUser");
    if (!s)
      box.innerHTML = `<a href="login.html?next=search.html" class="link-btn" style="text-decoration:none">Log in</a><a class="btn sm" href="registration.html">Register</a>`;
    else
      box.innerHTML = `${isHospital() ? `<button class="link-btn" id="myHolds" type="button">My reservations</button>` : `<a class="link-btn" href="${esc(MV.auth.home(s))}" style="text-decoration:none">Go to my page</a>`}
      <span class="hide-sm" style="font-weight:500">${esc(s.orgName)}</span><button class="link-btn" id="logout" type="button">Log out</button>`;
    $("#myHolds")?.addEventListener("click", openHolds);
    $("#logout")?.addEventListener("click", async () => {
      await MV.auth.logout();
      location.reload();
    });
  }

  async function suggestions() {
    try {
      const all = await MV.store.market.search({});
      const count = new Map();
      all.forEach((l) => count.set(l.generic, (count.get(l.generic) || 0) + 1));
      const rare = [...count.entries()]
        .filter(([, n]) => n === 1)
        .map(([g]) => g)
        .sort()
        .slice(0, 5);
      if (rare.length) {
        const s = $("#suggest");
        s.innerHTML =
          `<span>Hard to find:</span>` +
          rare
            .map(
              (g) =>
                `<button type="button" data-s="${esc(g)}">${esc(g)}</button>`,
            )
            .join("");
        s.hidden = false;
      }
    } catch (e) {}
  }

  document.addEventListener("DOMContentLoaded", async () => {
    loadBasket();
    saveBasket();
    renderNav();
    $("#state").innerHTML =
      `<option value="">All states</option>` +
      MV.config.STATES.map((s) => `<option>${esc(s)}</option>`).join("");
    const q0 = MV.ui.param("q");
    if (q0) {
      state.q = q0;
      $("#q").value = q0;
    }

    $("#searchForm").addEventListener("submit", (e) => {
      e.preventDefault();
      state.q = $("#q").value.trim();
      state.st = $("#state").value;
      runSearch(true);
    });
    $("#state").addEventListener("change", (e) => {
      state.st = e.target.value;
      state.q = $("#q").value.trim();
      runSearch(false);
    });
    $("#recent").addEventListener("change", (e) => {
      state.recent = e.target.checked;
      runSearch(false);
    });
    $("#sort").addEventListener("change", (e) => {
      state.sort = e.target.value;
      renderResults();
    });
    $("#suggest").addEventListener("click", (e) => {
      const b = e.target.closest("[data-s]");
      if (!b) return;
      $("#q").value = b.dataset.s;
      state.q = b.dataset.s;
      runSearch(true);
    });
    $("#results").addEventListener("click", (e) => {
      const add = e.target.closest("[data-add]");
      if (add) return addToBasket(add.dataset.add);
      if (e.target.closest("#moreBtn")) {
        state.shown += PAGE_GROUPS;
        renderResults();
      }
      if (e.target.closest("#retryBtn")) runSearch(false);
      if (e.target.closest("#clearBtn")) {
        state.q = "";
        state.st = "";
        state.recent = false;
        $("#q").value = "";
        $("#state").value = "";
        $("#recent").checked = false;
        runSearch(false);
      }
    });

    $("#basketBtn").addEventListener("click", openBasket);
    $("#basketBody").addEventListener("click", (e) => {
      const rm = e.target.closest("[data-rm]");
      if (rm) {
        state.basket = state.basket.filter((b) => b.key !== rm.dataset.rm);
        saveBasket();
        renderBasket();
        return;
      }
      const rs = e.target.closest("[data-reserve]");
      if (rs) startReserve(rs.dataset.reserve);
    });
    $("#basketBody").addEventListener("change", (e) => {
      const i = e.target.closest("[data-bq]");
      if (!i) return;
      const b = state.basket.find((x) => x.key === i.dataset.bq),
        q = Math.floor(Number(i.value));
      if (b && q >= 1) {
        b.quantity = q;
        saveBasket();
      }
      renderBasket();
    });
    $$("dialog").forEach((d) =>
      d.addEventListener("click", (e) => {
        if (e.target === d || e.target.closest("[data-close]")) d.close();
      }),
    );

    await runSearch(false);
    suggestions();

    // Coming back from the login page: reopen the basket where the person left off.
    let resume = null;
    try {
      resume = sessionStorage.getItem("mv:resume");
      sessionStorage.removeItem("mv:resume");
    } catch (e) {}
    if (resume && state.basket.length) {
      if (isHospital()) {
        toast("Welcome back. Your basket is saved.");
        openBasket();
      }
    }
  });
})();
