/* =========================================================
   MedVault – admin verification page
   Queue of registrations on the left, the selected
   application on the right with checklist and decision.
   The page is guarded by MV.auth (admin role). In the browser demo that is
   only a convenience: the backend MUST enforce the admin role on every route.
   ========================================================= */
(function () {
  const {
    $,
    $$,
    esc,
    icons,
    toast,
    pill,
    dateTime,
    dateOnly,
    timeAgo,
    fileSize,
    isExpired,
    param,
    openDocument,
  } = MV.ui;
  const FORMS = MV.config.FORMS;
  let REVIEWER = "Kemi A.";

  const state = { all: [], filter: "pending", query: "", selectedId: null };

  const matchesFilter = (o) =>
    state.filter === "pending"
      ? o.status === "under_review"
      : o.status === state.filter;
  const matchesQuery = (o) => {
    const q = state.query.toLowerCase();
    return (
      !q ||
      [o.fields.orgName, o.id, o.fields.state, o.fields.lga].some((v) =>
        (v || "").toLowerCase().includes(q),
      )
    );
  };

  /* ---------- queue ---------- */
  function renderQueue() {
    const counts = {
      pending: state.all.filter((o) => o.status === "under_review").length,
      needs_info: state.all.filter((o) => o.status === "needs_info").length,
      approved: state.all.filter((o) => o.status === "approved").length,
      rejected: state.all.filter((o) => o.status === "rejected").length,
    };
    $$("#filters .chip").forEach((c) => {
      const f = c.dataset.filter,
        label = {
          pending: "Pending",
          needs_info: "Needs info",
          approved: "Approved",
          rejected: "Rejected",
        }[f];
      c.textContent = counts[f] ? `${label} · ${counts[f]}` : label;
      c.setAttribute("aria-pressed", String(f === state.filter));
    });

    const items = state.all.filter((o) => matchesFilter(o) && matchesQuery(o));
    $("#queueCount").textContent =
      items.length + (items.length === 1 ? " application" : " applications");
    $("#queueList").innerHTML = items.length
      ? items
          .map(
            (o) => `
      <li><button class="q-item" type="button" data-id="${esc(o.id)}" aria-current="${o.id === state.selectedId}">
        <span class="t"><strong>${esc(o.fields.orgName)}</strong>
          <span>${esc(FORMS[o.type].label)} · ${esc(o.fields.state)} · ${timeAgo(o.status === "under_review" ? o.updatedAt : o.submittedAt)}</span></span>
        ${pill(o.status)}</button></li>`,
          )
          .join("")
      : `<li class="empty">${state.query ? "No matches for that search." : "Nothing here right now."}</li>`;

    $$("#queueList .q-item").forEach((b) =>
      b.addEventListener("click", () => select(b.dataset.id, true)),
    );
  }

  /* ---------- detail ---------- */
  function kvSection(org, section) {
    const fields = section.fields.filter((f) => !f.private);
    return `<hr class="divider"><h2 class="sec-title" style="font-size:16px">${esc(section.title)}</h2>
      <dl class="summary">${fields
        .map((f) => {
          let v = org.fields[f.name];
          if (f.type === "date" && v)
            v = dateOnly(v) + (isExpired(v) ? " (expired)" : "");
          return `<div class="${f.full ? "full" : ""}"><dt>${esc(f.label)}</dt><dd${f.type === "date" && isExpired(org.fields[f.name]) ? ' style="color:var(--danger)"' : ""}>${v ? esc(v) : '<span class="muted">Not provided</span>'}</dd></div>`;
        })
        .join("")}</dl>`;
  }

  function renderDetail(org) {
    const box = $("#detail");
    if (!org) {
      box.innerHTML = `<div class="empty" style="border:0;padding:48px 0">${icons.shield(28)}<p style="margin:10px 0 0">Select an application from the queue to review it.</p></div>`;
      return;
    }
    const cfg = FORMS[org.type];
    const expired = isExpired(org.fields[cfg.expiryField]);
    const checked = new Set(org.checklist || []);
    const decided = org.status !== "under_review";
    const last = [...org.history]
      .reverse()
      .find((h) => h.status === org.status);

    box.innerHTML = `
      <div class="detail-head">
        <div><h1>${esc(org.fields.orgName)}</h1>
          <p class="muted" style="margin:4px 0 0;font-size:14px">${esc(cfg.label)} · Submitted ${dateTime(org.submittedAt)} · <span class="ref">${esc(org.id)}</span></p></div>
        ${pill(org.status)}
      </div>
      ${expired ? `<div class="note bad"><strong>Licence expired</strong><p>The expiry date entered is in the past. This application can’t be approved until a renewed licence is uploaded.</p></div>` : ""}
      ${
        decided && last
          ? `<div class="note ${org.status === "approved" ? "ok" : org.status === "rejected" ? "bad" : "warn"}">
          <strong>${esc(MV.config.STATUS_LABELS[org.status])} by ${esc(last.by)} · ${dateTime(last.at)}</strong>
          <p>${last.note ? esc(last.note) : "No note was added."} You can still change the decision below.</p></div>`
          : ""
      }

      ${cfg.sections.map((s) => kvSection(org, s)).join("")}

      <hr class="divider"><h2 class="sec-title" style="font-size:16px">Documents</h2>
      <div class="stack" style="gap:10px">${org.documents
        .map(
          (d, i) => `
        <div class="doc"><span class="doc-icon">${icons.file(18)}</span>
          <span class="doc-text"><strong>${esc(d.label)}</strong><span>${esc(d.name)} · ${fileSize(d.size)}</span></span>
          <button class="link-btn" type="button" data-doc="${i}">View</button></div>`,
        )
        .join("")}</div>

      <hr class="divider">
      <form id="reviewForm" class="stack" novalidate>
        <fieldset class="checklist" style="border:0;margin:0;padding:0">
          <legend class="sec-title" style="font-size:16px;margin-bottom:12px">Reviewer checklist</legend>
          ${cfg.checklist.map((c, i) => `<label class="check strong"><input type="checkbox" name="check" value="${i}"${checked.has(i) ? " checked" : ""}><span>${esc(c)}</span></label>`).join("")}
        </fieldset>
        <div class="field">
          <label for="reviewNote">Note to applicant</label>
          <textarea class="input" id="reviewNote" placeholder="Required when requesting more info or rejecting. The applicant sees this." aria-describedby="noteError">${org.status === "under_review" ? "" : esc(org.reviewNote || "")}</textarea>
          <span class="error" id="noteError" hidden></span>
        </div>
        <p class="error" id="approveError" role="alert" hidden></p>
        <div class="actions end">
          <button class="btn danger" type="button" data-decide="rejected">Reject</button>
          <button class="btn secondary" type="button" data-decide="needs_info">Request more info</button>
          <button class="btn" type="button" data-decide="approved">Approve</button>
        </div>
      </form>

      <hr class="divider"><h2 class="sec-title" style="font-size:16px">Activity log</h2>
      <ul class="history">${[...org.history]
        .reverse()
        .map(
          (h) => `
        <li>${pill(h.status)}<span>${esc(h.by)}${h.note ? " – " + esc(h.note) : ""}</span><time datetime="${esc(h.at)}">${dateTime(h.at)}</time></li>`,
        )
        .join("")}</ul>`;

    $$("[data-doc]", box).forEach((b) =>
      b.addEventListener("click", () =>
        openDocument(org.documents[+b.dataset.doc]),
      ),
    );
    $$("[data-decide]", box).forEach((b) =>
      b.addEventListener("click", () => decide(org, b.dataset.decide, b)),
    );
    $("#reviewNote").addEventListener("input", () => {
      $("#noteError").hidden = true;
      $("#reviewNote").removeAttribute("aria-invalid");
    });
    $$('input[name="check"]', box).forEach((c) =>
      c.addEventListener("change", () => {
        $("#approveError").hidden = true;
      }),
    );
  }

  /* ---------- decisions ---------- */
  async function decide(org, status, btn) {
    const cfg = FORMS[org.type];
    const note = $("#reviewNote").value.trim();
    const checklist = $$('input[name="check"]:checked').map((c) => +c.value);

    if (status === "approved") {
      if (isExpired(org.fields[cfg.expiryField]))
        return showApproveError(
          "This licence has expired, so it can’t be approved. Request a renewed licence instead.",
        );
      if (checklist.length < cfg.checklist.length)
        return showApproveError("Tick every checklist item before approving.");
    } else if (!note) {
      $("#noteError").textContent =
        status === "rejected"
          ? "Explain why the application is rejected"
          : "Tell the applicant what you need";
      $("#noteError").hidden = false;
      $("#reviewNote").setAttribute("aria-invalid", "true");
      $("#reviewNote").focus();
      return;
    }

    if (
      status === "rejected" &&
      !confirm(
        `Reject ${org.fields.orgName}? They will need to register again.`,
      )
    )
      return;

    btn.classList.add("loading");
    try {
      await MV.store.review(org.id, {
        status,
        note,
        checklist,
        reviewer: REVIEWER,
      });
      toast(
        {
          approved: "Approved. ",
          needs_info: "Request sent. ",
          rejected: "Rejected. ",
        }[status] +
          org.fields.orgName +
          " has been notified.",
      );
      await refresh();
      // Move to the next pending application, if any
      const next = state.all.find((o) => matchesFilter(o) && matchesQuery(o));
      select(next ? next.id : null);
    } catch (err) {
      toast(err.message || "Couldn’t save the decision. Try again.");
      btn.classList.remove("loading");
    }
  }

  function showApproveError(msg) {
    const e = $("#approveError");
    e.textContent = msg;
    e.hidden = false;
  }

  /* ---------- selection & loading ---------- */
  function select(id, userClick) {
    state.selectedId = id;
    const org = state.all.find((o) => o.id === id) || null;
    renderQueue();
    renderDetail(org);
    if (org && MV.config.API_BASE && !org.full) {
      // the list only has summaries, so load the whole application
      MV.store
        .get(id)
        .then((full) => {
          if (!full) return;
          const i = state.all.findIndex((o) => o.id === id);
          if (i >= 0) state.all[i] = full;
          if (state.selectedId === id) renderDetail(full);
        })
        .catch((err) => toast(err.message || "Couldn’t open this application"));
    }
    history.replaceState(
      null,
      "",
      id ? "admin.html?id=" + encodeURIComponent(id) : "admin.html",
    );
    if (userClick && window.innerWidth <= 960)
      $("#detail").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function refresh() {
    try {
      state.all = await MV.store.list();
    } catch (err) {
      toast(err.message || "Couldn’t load applications");
      state.all = [];
    }
  }

  document.addEventListener("DOMContentLoaded", async () => {
    const session = MV.auth.require(["admin"]);
    if (!session) return;
    REVIEWER = session.name;
    $("#adminName").textContent = session.name + " · Platform admin";
    $("#adminAvatar").textContent = session.name
      .split(/\s+/)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
    $("#logout").addEventListener("click", async () => {
      await MV.auth.logout();
      location.href = "login.html?out=1";
    });
    await refresh();

    $$("#filters .chip").forEach((c) =>
      c.addEventListener("click", () => {
        state.filter = c.dataset.filter;
        const first = state.all.find(
          (o) => matchesFilter(o) && matchesQuery(o),
        );
        select(first ? first.id : null);
      }),
    );
    $("#search").addEventListener("input", (e) => {
      state.query = e.target.value.trim();
      renderQueue();
    });
    $("#resetDemo").addEventListener("click", async () => {
      if (
        !confirm(
          "Clear all registrations stored in this browser and reload the sample data?",
        )
      )
        return;
      MV.store.resetDemo();
      await refresh();
      state.filter = "pending";
      const first = state.all.find(matchesFilter);
      select(first ? first.id : null);
      toast("Demo data reset");
    });
    if (MV.config.API_BASE) $("#resetDemo").hidden = true;

    // Open the application from the URL, switching to its filter
    const wanted = state.all.find((o) => o.id === param("id"));
    if (wanted)
      state.filter =
        wanted.status === "under_review" ? "pending" : wanted.status;
    const first = wanted || state.all.find(matchesFilter);
    select(first ? first.id : null);

    // New registrations made in another tab appear without reloading
    window.addEventListener("storage", async (e) => {
      if (e.key !== "mv:organizations") return;
      await refresh();
      select(state.selectedId);
    });
  });
})();
