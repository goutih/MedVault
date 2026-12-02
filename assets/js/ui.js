/* =========================================================
   MedVault – shared UI helpers (theme, toast, formatting,
   icons and validation rules)
   ========================================================= */
(function () {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  /* ---------- theme (shares the landing page's choice) ---------- */
  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem("mv:theme");
    } catch (e) {}
    const theme =
      saved ||
      (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    document.documentElement.dataset.theme = theme;
    const btn = $("#themeBtn");
    if (btn)
      btn.addEventListener("click", () => {
        const next =
          document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        document.documentElement.dataset.theme = next;
        try {
          localStorage.setItem("mv:theme", next);
        } catch (e) {}
      });
  }

  /* ---------- toast ---------- */
  let toastTimer;
  function toast(msg) {
    let t = $("#toast");
    if (!t) {
      t = document.createElement("div");
      t.id = "toast";
      t.className = "toast";
      t.setAttribute("role", "status");
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
  }

  /* ---------- formatting ---------- */
  const esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const fileSize = (b) =>
    b >= 1e6
      ? (b / 1e6).toFixed(1) + " MB"
      : Math.max(1, Math.round(b / 1e3)) + " KB";
  const dateTime = (iso) =>
    new Date(iso).toLocaleString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  const dateOnly = (s) =>
    s
      ? new Date(s + (s.length === 10 ? "T00:00:00" : "")).toLocaleDateString(
          "en-GB",
          { day: "numeric", month: "short", year: "numeric" },
        )
      : "";
  function timeAgo(iso) {
    const m = Math.round((Date.now() - new Date(iso)) / 60000);
    if (m < 1) return "just now";
    if (m < 60) return m + " min ago";
    const h = Math.round(m / 60);
    if (h < 24) return h + " h ago";
    const d = Math.round(h / 24);
    return d + (d === 1 ? " day ago" : " days ago");
  }
  const isExpired = (s) => s && new Date(s + "T23:59:59") < new Date();
  const pill = (status) =>
    `<span class="pill ${esc(status)}">${esc(MV.config.STATUS_LABELS[status] || status)}</span>`;
  const param = (name) => new URLSearchParams(location.search).get(name);

  /* ---------- icons (inline SVG, inherit currentColor) ---------- */
  const svg = (d, s = 24, w = 2) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const icons = {
    check: (s) => svg('<path d="M5 12.5l4.5 4.5L19 7"/>', s, 2.6),
    upload: (s) => svg('<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>', s),
    file: (s) =>
      svg(
        '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5zM14 3v5h5"/>',
        s,
      ),
    clock: (s) =>
      svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', s),
    info: (s) =>
      svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>', s),
    x: (s) => svg('<path d="M6 6l12 12M18 6L6 18"/>', s, 2.4),
    shield: (s) =>
      svg(
        '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
        s,
      ),
  };

  /* ---------- validation ---------- */
  const rules = {
    email: (v) =>
      /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ||
      "Enter a valid email address, like name@example.ng",
    phone: (v) =>
      /^(\+?234|0)[789][01]\d{8}$/.test(v.replace(/[\s-]/g, "")) ||
      "Enter a Nigerian phone number, like 0803 000 0000",
    cac: (v) =>
      /^(RC|BN|IT)\s?\d{4,8}$/i.test(v.trim()) ||
      "Use the format RC 1234567 (or BN / IT for business names and trustees)",
    url: (v) =>
      /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(\/\S*)?$/i.test(v.trim()) ||
      "Enter a valid website address",
    future: (v) =>
      !isExpired(v) ||
      "This date has passed. Expired licences can’t be approved, so upload your renewed licence.",
    password: (v) =>
      (v.length >= 8 && /[a-z]/i.test(v) && /\d/.test(v)) ||
      "Use at least 8 characters, including a letter and a number",
  };

  /* Returns an error message, or "" if the value is fine. */
  function validateValue(field, value, allValues) {
    const v = (value || "").trim();
    if (!v) {
      if (!field.required) return "";
      return (
        field.requiredMsg ||
        (field.type === "select"
          ? "Choose an option"
          : "Enter " + field.label.toLowerCase())
      );
    }
    if (!field.rule) return "";
    if (field.rule.startsWith("match:")) {
      return v === (allValues[field.rule.slice(6)] || "").trim()
        ? ""
        : "Passwords don’t match";
    }
    const r = rules[field.rule] ? rules[field.rule](value) : true;
    return r === true ? "" : r;
  }

  function validateFile(file) {
    if (!file) return "Upload this document";
    if (!MV.config.ALLOWED_FILE_TYPES.includes(file.type))
      return "Upload a PDF, JPG or PNG file";
    if (file.size > MV.config.MAX_FILE_MB * 1e6)
      return "File is larger than " + MV.config.MAX_FILE_MB + " MB";
    return "";
  }

  function readAsDataUrl(file) {
    return new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => resolve(null);
      r.readAsDataURL(file);
    });
  }

  /* Opens a stored document (data URL) in a new tab. */
  function openDocument(doc) {
    if (doc.url) {
      window.open(doc.url, "_blank", "noopener");
      return;
    }
    if (!doc.dataUrl) {
      toast(
        "No preview stored for this file. It will open once the backend stores uploads.",
      );
      return;
    }
    const w = window.open();
    if (!w) {
      toast("Allow pop-ups to view documents");
      return;
    }
    const isImg = doc.type.startsWith("image/");
    w.document.title = doc.name;
    w.document.body.style.margin = "0";
    w.document.body.innerHTML = isImg
      ? `<img src="${doc.dataUrl}" alt="${esc(doc.name)}" style="max-width:100%;display:block;margin:auto">`
      : `<iframe src="${doc.dataUrl}" title="${esc(doc.name)}" style="border:0;width:100vw;height:100vh"></iframe>`;
  }

  MV.ui = {
    $,
    $$,
    initTheme,
    toast,
    esc,
    fileSize,
    dateTime,
    dateOnly,
    timeAgo,
    isExpired,
    pill,
    param,
    icons,
    rules,
    validateValue,
    validateFile,
    readAsDataUrl,
    openDocument,
  };

  // Apply the saved theme straight away (before paint); bind the button once the DOM is ready.
  (function applyTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem("mv:theme");
    } catch (e) {}
    document.documentElement.dataset.theme =
      saved ||
      (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  })();
  document.addEventListener("DOMContentLoaded", initTheme);
})();
