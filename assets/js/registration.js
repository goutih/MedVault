/* =========================================================
   MedVault – registration page
   Step 1: choose type  →  Step 2: details & licences
   →  Step 3: review & submit  →  status.html?id=...
   Also handles resubmission: registration.html?edit=MV-XXXXXX
   ========================================================= */
(function () {
  const {
    $,
    $$,
    esc,
    icons,
    toast,
    fileSize,
    dateOnly,
    validateValue,
    validateFile,
    readAsDataUrl,
    param,
  } = MV.ui;
  const FORMS = MV.config.FORMS;

  const state = {
    step: 1,
    type: null, // "hospital" | "pharmacy"
    files: {}, // new uploads: { docPremises: File, ... }
    existingDocs: {}, // when editing: documents already stored
    editId: null, // when resubmitting
    editing: false,
    leaving: false, // set before intentional navigation so we skip the "unsaved changes" prompt
  };
  const DRAFT_KEY = "mv:draft";

  /* ---------- helpers ---------- */
  const form = () => FORMS[state.type];
  // In API mode the admin person lives on the user record, so it isn't edited here.
  const hideSection = (s) =>
    state.editing && !!MV.config.API_BASE && s.id === "admin";
  const allFields = () =>
    form()
      .sections.filter((s) => !hideSection(s))
      .flatMap((s) => s.fields)
      .filter((f) => !(state.editing && f.private));
  const allUploads = () => form().sections.flatMap((s) => s.uploads || []);
  const valueOf = (name) => {
    const el = $("#f-" + name);
    return el ? el.value : "";
  };
  const values = () =>
    Object.fromEntries(allFields().map((f) => [f.name, valueOf(f.name)]));

  /* ---------- step navigation ---------- */
  let firstRender = true;
  function goTo(step) {
    state.step = step;
    [1, 2, 3].forEach((n) => {
      $("#step" + n).hidden = n !== step;
    });
    $$("#stepper li").forEach((li) => {
      const n = +li.dataset.step;
      li.classList.toggle("current", n === step);
      li.classList.toggle("done", n < step);
      li.querySelector(".dot").innerHTML = n < step ? icons.check(14) : n;
      if (n === step) li.setAttribute("aria-current", "step");
      else li.removeAttribute("aria-current");
    });
    if (firstRender) {
      firstRender = false;
      return;
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
    const heading = $("#step" + step + " h1");
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
    }
  }

  /* ---------- step 1 ---------- */
  function initStep1() {
    $$("[data-tick]").forEach((li) =>
      li.insertAdjacentHTML("afterbegin", icons.check(16)),
    );
    $$('input[name="orgType"]').forEach((r) =>
      r.addEventListener("change", () => {
        $("#typeError").hidden = true;
        $("#toStep2").textContent =
          "Continue as a " + (r.value === "hospital" ? "hospital" : "pharmacy");
      }),
    );
    $("#toStep2").addEventListener("click", () => {
      const picked = $('input[name="orgType"]:checked');
      if (!picked) {
        $("#typeError").hidden = false;
        return;
      }
      startForm(picked.value);
    });
  }

  function startForm(type, prefill) {
    if (state.type !== type) state.files = {};
    state.type = type;
    renderForm(prefill || loadDraft(type));
    history.replaceState(
      null,
      "",
      location.pathname + location.search + "#" + type,
    );
    goTo(2);
  }

  /* ---------- step 2: render the form from config ---------- */
  function fieldHtml(f) {
    const id = "f-" + f.name,
      err = "e-" + f.name,
      hint = f.hint ? "h-" + f.name : "";
    const describedBy = [hint, err].filter(Boolean).join(" ");
    const req = f.required ? " required" : "";
    const opt = f.required ? "" : ' <span class="opt">(optional)</span>';
    let control;
    if (f.type === "select") {
      const opts = f.options === "STATES" ? MV.config.STATES : f.options;
      control = `<select class="input" id="${id}" name="${f.name}"${req} aria-describedby="${describedBy}">
        <option value="">Select…</option>${opts.map((o) => `<option>${esc(o)}</option>`).join("")}</select>`;
    } else if (f.type === "password") {
      control = `<div class="pw"><input class="input" id="${id}" name="${f.name}" type="password" placeholder="${esc(f.placeholder || "")}" autocomplete="new-password"${req} aria-describedby="${describedBy}">
        <button type="button" data-toggle="${id}" aria-label="Show password">Show</button></div>`;
    } else {
      const auto = { email: "email", tel: "tel" }[f.type] || "off";
      control = `<input class="input" id="${id}" name="${f.name}" type="${f.type || "text"}" placeholder="${esc(f.placeholder || "")}" autocomplete="${auto}"${req} aria-describedby="${describedBy}">`;
    }
    return `<div class="field${f.full ? " full" : ""}">
      <label for="${id}">${esc(f.label)}${opt}</label>${control}
      ${f.hint ? `<span class="hint" id="${hint}">${esc(f.hint)}</span>` : ""}
      <span class="error" id="${err}" hidden></span></div>`;
  }

  function uploadHtml(u) {
    const existing = state.existingDocs[u.name];
    const types = MV.config.ALLOWED_FILE_TYPES.join(",");
    return `<div class="field">
      <span class="label" id="l-${u.name}">${esc(u.label)}</span>
      <label class="upload${existing ? " has-file" : ""}" id="u-${u.name}">
        <input type="file" id="f-${u.name}" accept="${types}" aria-labelledby="l-${u.name}" aria-describedby="e-${u.name}">
        <span data-icon>${existing ? icons.check(24) : icons.upload(24)}</span>
        <strong data-title>${existing ? "Replace document" : "Upload document"}</strong>
        <span data-hint>${existing ? `<span class="file-name">${esc(existing.name)}</span> · ${fileSize(existing.size)}` : `PDF, JPG or PNG · max ${MV.config.MAX_FILE_MB} MB`}</span>
      </label>
      <span class="error" id="e-${u.name}" hidden></span></div>`;
  }

  function renderForm(prefill) {
    const cfg = form();
    $("#s2title").textContent = state.editing
      ? "Update your registration"
      : cfg.title;
    $("#s2sub").textContent = state.editing
      ? "Fix anything the reviewer asked about, then resubmit. Leave a document as it is to keep the one you already sent."
      : cfg.sub;

    $("#formBody").innerHTML = cfg.sections
      .map((s, i) => {
        if (hideSection(s)) return "";
        const fields = s.fields.filter((f) => !(state.editing && f.private));
        if (!fields.length && !s.uploads) return "";
        return `${i ? '<hr class="divider">' : ""}
        <fieldset class="stack" style="border:0;margin:0;padding:0;gap:18px" id="sec-${s.id}">
          <legend class="sr-only">${esc(s.title)}</legend>
          <div><h2 class="sec-title">${esc(s.title)}</h2><p class="sec-sub">${esc(s.sub)}</p></div>
          <div class="grid">${fields.map(fieldHtml).join("")}</div>
          ${s.uploads ? `<div class="grid">${s.uploads.map(uploadHtml).join("")}</div>` : ""}
        </fieldset>`;
      })
      .join("");

    // prefill values (draft or record being edited)
    if (prefill)
      Object.entries(prefill).forEach(([k, v]) => {
        const el = $("#f-" + k);
        if (el && el.type !== "file" && el.type !== "password") el.value = v;
      });
    // restore files chosen earlier in this session (e.g. after going back from review)
    Object.entries(state.files).forEach(([k, file]) => showFile(k, file));

    bindFormEvents();
  }

  function bindFormEvents() {
    allFields().forEach((f) => {
      const el = $("#f-" + f.name);
      el.addEventListener("blur", () => checkField(f));
      el.addEventListener("input", () => {
        if (el.getAttribute("aria-invalid") === "true") checkField(f);
        if (f.name === "password" && $("#f-confirmPassword")?.value)
          checkField(allFields().find((x) => x.name === "confirmPassword"));
        saveDraft();
      });
      if (f.type === "select")
        el.addEventListener("change", () => {
          checkField(f);
          saveDraft();
        });
    });
    $$("[data-toggle]").forEach((b) =>
      b.addEventListener("click", () => {
        const input = $("#" + b.dataset.toggle);
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        b.textContent = show ? "Hide" : "Show";
        b.setAttribute("aria-label", show ? "Hide password" : "Show password");
      }),
    );
    allUploads().forEach((u) => {
      const input = $("#f-" + u.name),
        box = $("#u-" + u.name);
      input.addEventListener("change", () => {
        if (input.files[0]) handleFile(u.name, input.files[0]);
      });
      ["dragenter", "dragover"].forEach((ev) =>
        box.addEventListener(ev, (e) => {
          e.preventDefault();
          box.classList.add("drag");
        }),
      );
      ["dragleave", "drop"].forEach((ev) =>
        box.addEventListener(ev, () => box.classList.remove("drag")),
      );
      box.addEventListener("drop", (e) => {
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (f) handleFile(u.name, f);
      });
    });
  }

  function setError(name, msg) {
    const el = $("#f-" + name),
      err = $("#e-" + name);
    if (!err) return;
    err.textContent = msg;
    err.hidden = !msg;
    if (el && el.type !== "file")
      el.setAttribute("aria-invalid", msg ? "true" : "false");
    const box = $("#u-" + name);
    if (box) box.classList.toggle("invalid", !!msg);
  }

  function checkField(f) {
    const msg = validateValue(f, valueOf(f.name), values());
    setError(f.name, msg);
    return !msg;
  }

  function handleFile(key, file) {
    const msg = validateFile(file);
    if (msg) {
      setError(key, msg);
      $("#f-" + key).value = "";
      return;
    }
    state.files[key] = file;
    setError(key, "");
    showFile(key, file);
  }

  function showFile(key, file) {
    const box = $("#u-" + key);
    if (!box) return;
    box.classList.add("has-file");
    box.querySelector("[data-icon]").innerHTML = icons.check(24);
    box.querySelector("[data-title]").textContent = "Replace document";
    box.querySelector("[data-hint]").innerHTML =
      `<span class="file-name">${esc(file.name)}</span> · ${fileSize(file.size)}`;
  }

  function validateAll() {
    let first = null;
    allFields().forEach((f) => {
      if (!checkField(f) && !first) first = $("#f-" + f.name);
    });
    allUploads().forEach((u) => {
      const ok = state.files[u.name] || state.existingDocs[u.name];
      setError(u.name, ok ? "" : "Upload this document");
      if (!ok && !first) first = $("#u-" + u.name);
    });
    if (first) {
      first.scrollIntoView({ behavior: "smooth", block: "center" });
      (first.tagName === "LABEL" ? first.querySelector("input") : first).focus({
        preventScroll: true,
      });
      toast("Some details need attention");
      return false;
    }
    return true;
  }

  /* ---------- draft (sessionStorage, never includes passwords) ---------- */
  function saveDraft() {
    if (state.editing) return;
    const v = values();
    delete v.password;
    delete v.confirmPassword;
    try {
      sessionStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ type: state.type, values: v }),
      );
    } catch (e) {}
  }
  function loadDraft(type) {
    try {
      const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY));
      return d && d.type === type ? d.values : null;
    } catch (e) {
      return null;
    }
  }

  /* ---------- step 3: review ---------- */
  function displayValue(f, v) {
    if (!v) return '<span class="muted">Not provided</span>';
    if (f.type === "date") return esc(dateOnly(v));
    return esc(v);
  }

  function renderReview() {
    const v = values();
    $("#reviewBody").innerHTML = form()
      .sections.filter((s) => !hideSection(s))
      .map((s, i) => {
        const fields = s.fields.filter((f) => !f.private);
        const docs = (s.uploads || [])
          .map((u) => {
            const file = state.files[u.name] || state.existingDocs[u.name];
            return `<div class="doc"><span class="doc-icon">${icons.file(18)}</span>
          <span class="doc-text"><strong>${esc(u.label)}</strong><span>${esc(file.name)} · ${fileSize(file.size)}</span></span></div>`;
          })
          .join("");
        return `${i ? '<hr class="divider">' : ""}
        <div class="stack" style="gap:16px">
          <div class="sum-head"><h2 class="sec-title">${esc(s.title)}</h2>
            <button class="link-btn" type="button" data-edit="${s.id}">Edit</button></div>
          <dl class="summary">${fields.map((f) => `<div class="${f.full ? "full" : ""}"><dt>${esc(f.label)}</dt><dd>${displayValue(f, v[f.name])}</dd></div>`).join("")}
            ${s.id === "admin" && !state.editing ? `<div><dt>Password</dt><dd>••••••••</dd></div>` : ""}</dl>
          ${docs ? `<div class="stack" style="gap:10px">${docs}</div>` : ""}
        </div>`;
      })
      .join("");
    $$("[data-edit]").forEach((b) =>
      b.addEventListener("click", () => {
        goTo(2);
        const sec = $("#sec-" + b.dataset.edit);
        setTimeout(() => {
          sec.scrollIntoView({ behavior: "smooth", block: "start" });
          sec.querySelector("input,select")?.focus({ preventScroll: true });
        }, 50);
      }),
    );
  }

  /* ---------- submit ---------- */
  async function submit() {
    if (!$("#consent").checked) {
      $("#consentError").hidden = false;
      $("#consent").focus();
      return;
    }
    const btn = $("#submitBtn");
    btn.classList.add("loading");
    btn.textContent = "Submitting…";
    try {
      const fields = values();
      delete fields.password;
      delete fields.confirmPassword;
      const documents = [];
      for (const u of allUploads()) {
        const file = state.files[u.name];
        if (file)
          documents.push({
            key: u.name,
            label: u.label,
            name: file.name,
            size: file.size,
            type: file.type,
            dataUrl: MV.config.API_BASE ? null : await readAsDataUrl(file),
          });
        else documents.push(state.existingDocs[u.name]);
      }
      const payload = { type: state.type, fields, documents };
      // The password only goes to the backend (which must hash it). It is never stored in the browser.
      if (MV.config.API_BASE && !state.editing)
        payload.password = valueOf("password");

      const org = state.editing
        ? await MV.store.resubmit(state.editId, payload, state.files)
        : await MV.store.create(payload, state.files);

      // Demo mode only: keep a hashed login so the new account can sign in once approved.
      if (!state.editing)
        await MV.auth.saveCredentials(
          fields.adminEmail,
          valueOf("password"),
          org.id,
          fields.adminName,
          state.type,
        );

      try {
        localStorage.setItem("mv:lastId", org.id);
        sessionStorage.removeItem(DRAFT_KEY);
      } catch (e) {}
      state.leaving = true;
      location.href =
        "status.html?id=" +
        encodeURIComponent(org.id) +
        (state.editing ? "&updated=1" : "&new=1");
    } catch (err) {
      toast(err.message || "Something went wrong. Please try again.");
      btn.classList.remove("loading");
      btn.textContent = "Submit for verification";
    }
  }

  /* ---------- edit mode (resubmission) ---------- */
  async function initEdit(id) {
    const org = await MV.store.get(id);
    if (!org) {
      toast("We couldn’t find that registration");
      return false;
    }
    if (org.status === "approved" || org.status === "rejected") {
      location.href = "status.html?id=" + encodeURIComponent(id);
      return true;
    }
    state.editing = true;
    state.editId = id;
    org.documents.forEach((d) => {
      if (d) state.existingDocs[d.key] = d;
    });
    $(`input[name="orgType"][value="${org.type}"]`).checked = true;
    startForm(org.type, org.fields);
    $$("#stepper li")[0].style.pointerEvents = "none";
    $("#backTo1").textContent = "Cancel";
    if (org.reviewNote) {
      const n = $("#resubmitNote");
      n.innerHTML = `<strong>Reviewer’s note</strong><p>${esc(org.reviewNote)}</p>`;
      n.hidden = false;
    }
    return true;
  }

  /* ---------- wire up ---------- */
  document.addEventListener("DOMContentLoaded", async () => {
    initStep1();
    $("#loginBtn").addEventListener("click", () => {
      location.href = "login.html";
    });
    $("#backTo1").addEventListener("click", () => {
      if (state.editing) {
        state.leaving = true;
        location.href = "status.html?id=" + encodeURIComponent(state.editId);
        return;
      }
      goTo(1);
    });
    $("#regForm").addEventListener("submit", (e) => {
      e.preventDefault();
      if (validateAll()) {
        renderReview();
        goTo(3);
      }
    });
    $("#backTo2").addEventListener("click", () => goTo(2));
    $("#consent").addEventListener("change", () => {
      $("#consentError").hidden = true;
    });
    $("#submitBtn").addEventListener("click", submit);

    const editId = param("edit");
    if (editId && (await initEdit(editId))) return;

    const hash = location.hash.slice(1);
    if (FORMS[hash]) {
      $(`input[name="orgType"][value="${hash}"]`).checked = true;
      $("#toStep2").textContent = "Continue as a " + hash;
      startForm(hash);
    } else {
      goTo(1);
    }
  });

  // Warn before leaving with unsent changes
  window.addEventListener("beforeunload", (e) => {
    if (state.step > 1 && !state.leaving) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
})();
