/* =========================================================
   MedVault – status page (status.html?id=MV-XXXXXX)
   Shows where a registration is in verification and what
   the applicant should do next.
   ========================================================= */
(function () {
  const { $, esc, icons, toast, pill, dateTime, fileSize, param } = MV.ui;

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

  function downloadCsvTemplate() {
    const csv = CSV_HEADERS.join(",") + "\n" + CSV_EXAMPLE.join(",") + "\n";
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), {
      href: url,
      download: "medvault-stock-template.csv",
    });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* Copy for each status: icon, heading, intro and timeline. */
  function content(org) {
    const name = esc(org.fields.orgName);
    const email = esc(org.fields.adminEmail);
    const submitted = dateTime(org.submittedAt);
    const lastBy = [...org.history]
      .reverse()
      .find((h) => h.status === org.status);
    const decided = lastBy ? dateTime(lastBy.at) : "";
    const canList =
      org.type === "pharmacy"
        ? "list your stock"
        : "search verified pharmacies";

    const map = {
      under_review: {
        icon: icons.clock(26),
        title: "We’re checking your licences",
        intro: `${name} was submitted on ${submitted}. Most reviews finish within 1–2 working days. We’ll email ${email} as soon as there’s a decision.`,
        steps: [
          ["done", "Submitted", submitted],
          [
            "now",
            "Under review",
            "A MedVault reviewer is checking your licence details",
          ],
          [
            "next",
            "Approved",
            `Your verified badge appears and you can ${canList}`,
          ],
        ],
      },
      needs_info: {
        icon: icons.info(26),
        title: "We need a little more information",
        intro: `A reviewer looked at ${name} and needs something before they can approve it. Update your registration and it goes straight back into review.`,
        steps: [
          ["done", "Submitted", submitted],
          ["warn", "More information needed", decided],
          [
            "next",
            "Approved",
            `Your verified badge appears and you can ${canList}`,
          ],
        ],
      },
      approved: {
        icon: icons.shield(26),
        title: "You’re verified",
        intro: `${name} was approved on ${decided}. Hospitals and pharmacies now see your verified badge. You can ${canList} as soon as you log in.`,
        steps: [
          ["done", "Submitted", submitted],
          [
            "done",
            "Reviewed",
            "Licences checked against the official register",
          ],
          ["done", "Approved", decided],
        ],
      },
      rejected: {
        icon: icons.x(24),
        title: "We couldn’t approve this registration",
        intro: `The reviewer couldn’t verify ${name} against the official register. You can start a new registration once the problem below is fixed.`,
        steps: [
          ["done", "Submitted", submitted],
          ["done", "Reviewed", "Licence details checked"],
          ["bad", "Not approved", decided],
        ],
      },
    };
    return map[org.status] || map.under_review;
  }

  function timeline(steps) {
    const dot = (s) =>
      s === "done"
        ? icons.check(13)
        : s === "warn"
          ? icons.info(14)
          : s === "bad"
            ? icons.x(12)
            : "";
    return `<ol class="timeline">${steps
      .map(
        ([s, t, d]) => `
      <li class="${s}"><span class="tl-dot">${dot(s)}</span><div><strong>${esc(t)}</strong><span>${esc(d)}</span></div></li>`,
      )
      .join("")}</ol>`;
  }

  function docPill(status) {
    const [cls, label] = {
      under_review: ["under_review", "Under review"],
      needs_info: ["needs_info", "Check note"],
      approved: ["approved", "Verified"],
      rejected: ["rejected", "Not verified"],
    }[status] || ["under_review", "Under review"];
    return `<span class="pill ${cls}">${label}</span>`;
  }

  function render(org) {
    const c = content(org);
    const docs = org.documents
      .map(
        (d) => `
      <div class="doc"><span class="doc-icon">${icons.file(18)}</span>
        <span class="doc-text"><strong>${esc(d.label)}</strong><span>${esc(d.name)} · ${fileSize(d.size)}</span></span>
        ${docPill(org.status)}</div>`,
      )
      .join("");

    let note = "",
      actions = "";
    if (org.status === "under_review") {
      note =
        org.type === "pharmacy"
          ? `<div class="note"><strong>While you wait</strong><p>You can’t list stock until you’re verified, but you can prepare your stock list as a CSV so you can upload it the moment you’re approved. Prices are in naira.</p></div>`
          : `<div class="note"><strong>While you wait</strong><p>Think about which staff need accounts (doctors, pharmacy desk). You’ll be able to invite them as soon as you’re approved.</p></div>`;
      actions = `<a class="btn secondary" href="registration.html?edit=${encodeURIComponent(org.id)}">Edit submission</a>
        ${org.type === "pharmacy" ? '<button class="btn secondary" type="button" data-csv>Download stock CSV template</button>' : ""}`;
    } else if (org.status === "needs_info") {
      note = `<div class="note warn"><strong>Reviewer’s note</strong><p>${esc(org.reviewNote || "Please check your details and documents.")}</p></div>`;
      actions = `<a class="btn" href="registration.html?edit=${encodeURIComponent(org.id)}">Update registration</a>`;
    } else if (org.status === "approved") {
      note = `<div class="note ok"><strong>What’s next</strong><p>Log in to invite your staff${org.type === "pharmacy" ? " and upload your stock. Listings show hospitals how recently you confirmed stock, so update it often." : " and start searching for medicines."}</p></div>`;
      actions = `<button class="btn" type="button" data-login>Log in to MedVault</button>
        ${org.type === "pharmacy" ? '<button class="btn secondary" type="button" data-csv>Download stock CSV template</button>' : ""}`;
    } else if (org.status === "rejected") {
      note = `<div class="note bad"><strong>Reason</strong><p>${esc(org.reviewNote || "Licence details could not be verified.")}</p></div>`;
      actions = `<a class="btn" href="registration.html">Start a new registration</a><a class="btn secondary" href="mailto:support@medvault.ng?subject=Registration%20${encodeURIComponent(org.id)}">Contact support</a>`;
    }

    const card = $("#statusCard");
    card.innerHTML = `
      <div class="row-center"><span class="status-icon ${org.status}">${c.icon}</span>${pill(org.status)}
        <span class="muted" style="font-size:14px;margin-left:auto">Reference <span class="ref">${esc(org.id)}</span></span></div>
      <h1 class="page-title">${c.title}</h1>
      <p class="page-sub" style="margin:0">${c.intro}</p>
      ${org.status === "needs_info" || org.status === "rejected" ? note : ""}
      ${timeline(c.steps)}
      <hr class="divider">
      <h2 class="sec-title" style="font-size:17px">Submitted documents</h2>
      <div class="stack" style="gap:10px">${docs}</div>
      ${org.status === "under_review" || org.status === "approved" ? note : ""}
      <div class="actions" style="justify-content:flex-start">${actions}</div>
      <p class="muted" style="margin:0;font-size:13px">Keep your reference. You can come back to this page any time at status.html.</p>`;
    card.hidden = false;
    $("#lookup").hidden = true;
    card
      .querySelectorAll("[data-csv]")
      .forEach((b) => b.addEventListener("click", downloadCsvTemplate));
    card.querySelectorAll("[data-login]").forEach((b) =>
      b.addEventListener("click", () => {
        location.href = "login.html";
      }),
    );
    document.title =
      (MV.config.STATUS_LABELS[org.status] || "Status") +
      " – " +
      org.fields.orgName +
      " – MedVault";
  }

  async function load(id) {
    const org = await MV.store.get(
      MV.config.API_BASE ? id : id.trim().toUpperCase(),
    );
    if (!org) return false;
    // Approval may have happened since they logged in: keep the saved session up to date.
    const cur = MV.auth.current();
    if (MV.config.API_BASE && cur && cur.orgStatus !== org.status)
      await MV.auth.refresh();
    render(org);
    history.replaceState(
      null,
      "",
      "status.html?id=" + encodeURIComponent(org.id),
    );
    return true;
  }

  document.addEventListener("DOMContentLoaded", async () => {
    // With the backend, a status is only shown to the signed-in organisation.
    if (MV.config.API_BASE && !MV.auth.require(["pharmacy", "hospital"]))
      return;
    const id = MV.config.API_BASE
      ? "me"
      : param("id") ||
        (() => {
          try {
            return localStorage.getItem("mv:lastId");
          } catch (e) {
            return null;
          }
        })();
    if (param("new"))
      toast("Registration submitted. We’ve started checking your licences.");
    if (param("updated"))
      toast("Thanks, your updated registration is back in review.");

    if (!id || !(await load(id))) {
      $("#lookup").hidden = false;
      if (param("id")) {
        $("#refInput").value = param("id");
        $("#refError").textContent =
          "We couldn’t find a registration with that reference.";
        $("#refError").hidden = false;
      }
    }

    $("#lookupForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const v = $("#refInput").value.trim();
      const err = $("#refError");
      if (!v) {
        err.textContent = "Enter your reference";
        err.hidden = false;
        return;
      }
      if (!(await load(v))) {
        err.textContent =
          "We couldn’t find a registration with that reference. Check it and try again.";
        err.hidden = false;
      }
    });
    $("#refInput").addEventListener("input", () => {
      $("#refError").hidden = true;
    });

    // If another tab (e.g. the admin page) changes the record, refresh.
    window.addEventListener("storage", async (e) => {
      const cur = param("id");
      if (e.key === "mv:organizations" && cur) {
        const org = await MV.store.get(cur);
        if (org) render(org);
      }
    });
  });
})();
