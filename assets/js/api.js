// The API wrapper. All calls return a Promise that resolves to the JSON response, or rejects with an Error with a .status property (0 = network error, 401 = not logged in, 429 = too many requests, etc). The API_BASE is set in config.js.
window.MV = window.MV || {};

(function () {
  const base = () => (MV.config.API_BASE || "").replace(/\/+$/, "");

  function query(params) {
    const q = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") q.set(k, v);
    });
    const s = q.toString();
    return s ? "?" + s : "";
  }

  // Plain fields + files → FormData. files = { fieldName: File }
  function formData(fields, files) {
    const fd = new FormData();
    Object.entries(fields || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") fd.append(k, v);
    });
    Object.entries(files || {}).forEach(([k, f]) => {
      if (f) fd.append(k, f);
    });
    return fd;
  }

  async function request(method, path, { json, form } = {}) {
    if (!MV.config.API_BASE)
      throw Object.assign(new Error("API_BASE is not set"), { status: 0 });
    const opts = { method, credentials: "include", headers: {} };
    if (form)
      opts.body = form; // browser sets the multipart boundary
    else if (json !== undefined) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(json);
    }
    let res;
    try {
      res = await fetch(base() + path, opts);
    } catch (e) {
      throw Object.assign(
        new Error("Can't reach the server. Check your connection."),
        { status: 0, network: true },
      );
    }

    let data = null;
    try {
      data = await res.json();
    } catch (e) {
      /* empty or non-JSON body */
    }
    if (!res.ok) {
      throw Object.assign(
        new Error((data && data.message) || "Something went wrong"),
        { status: res.status },
      );
    }
    return data;
  }

  const get = (p) => request("GET", p);
  const post = (p, json) => request("POST", p, { json: json || {} });

  MV.api = {
    /* ---------- health ---------- */
    health: () => get("/health"),

    /* ---------- auth (login.js, auth.js, admin.js) ---------- */
    auth: {
      login: (email, password) => post("/auth/login", { email, password }), // 401 wrong details, 429 locked
      logout: () => post("/auth/logout"),
      me: () => get("/auth/me"), // { id, name, email, role, organisation }
    },

    /* ---------- registration (registration.js) ----------
       fields: name, cacNumber, phone, email, street, state, lga,
               adminName, adminEmail, adminPhone, adminJobTitle, password, consent: "true"
       pharmacy adds: pcnPremisesLicenceNumber, licenceExpiry, superintendentName, superintendentPcnNumber
                      files { premisesLicence, pharmacistLicence }
       hospital adds: facilityType, facilityRegistrationNumber, registrationExpiry, website,
                      medicalDirectorName, mdcnFolioNumber
                      files { facilityCertificate, mdcnLicence }
       Success (201) also logs the person in.                                  */
    register: {
      pharmacy: (fields, files) =>
        request("POST", "/register/pharmacy", {
          form: formData(fields, files),
        }),
      hospital: (fields, files) =>
        request("POST", "/register/hospital", {
          form: formData(fields, files),
        }),
    },

    /* ---------- my organisation (status.js, post-login routing) ---------- */
    organisation: {
      me: () => get("/organisation/me"), // details + timeline [{step, done, current, at}]
      // Only the org admin, only while status is "needs_info". Send only what changed.
      update: (fields, files) =>
        request("PATCH", "/organisation/me", { form: formData(fields, files) }),
    },

    /* ---------- platform admin (admin.js) ---------- */
    admin: {
      // status: under_review | needs_info | approved | rejected  → { counts, organisations }
      list: (status) => get("/admin/organisations" + query({ status })),
      get: (id) => get(`/admin/organisations/${id}`),
      // Use as a link/href: opens the uploaded file in a new tab (cookie is sent)
      documentUrl: (id, docId) =>
        `${base()}/admin/organisations/${id}/documents/${docId}`,
      // note is required for reject and request-info; checklist = [true/false, ...] in the server's order
      approve: (id, checklist, note) =>
        post(`/admin/organisations/${id}/approve`, { checklist, note }),
      reject: (id, checklist, note) =>
        post(`/admin/organisations/${id}/reject`, { checklist, note }),
      requestInfo: (id, checklist, note) =>
        post(`/admin/organisations/${id}/request-info`, { checklist, note }),
    },

    /* ---------- pharmacy stock (stock.js) ---------- */
    stock: {
      // opts: { filter: all|in_stock|low_stock|out_of_stock, search, page, limit }
      // → { stats:{listed,needConfirming}, counts, items:[...], pagination }
      list: (opts) => get("/stock" + query(opts)),
      // item: { genericName, brandName, strength, form, nafdacNumber, batchExpiry (yyyy-mm-dd), quantity, priceNaira }
      add: (item) => post("/stock", item),
      update: (id, changes) =>
        request("PATCH", `/stock/${id}`, { json: changes }),
      remove: (id) => request("DELETE", `/stock/${id}`),
      confirmAll: () => post("/stock/confirm-all"), // → { confirmed: n }
      templateUrl: () => `${base()}/stock/template`, // CSV download link
      importPreview: (file) =>
        request("POST", "/stock/import/preview", {
          form: formData({}, { file }),
        }),
      importCsv: (file) =>
        request("POST", "/stock/import", { form: formData({}, { file }) }),
    },

    /* ---------- holds (search.js, and the Hold requests page) ---------- */
    holds: {
      // Hospital only. q needs at least 2 letters.
      search: (q) => get("/holds/search" + query({ q })),
      // Hospital. One medicine per hold. pin = 4 to 6 digits chosen by the patient. → { id, code, status }
      create: ({ stockItemId, quantity, patientName, patientPhone, pin }) =>
        post("/holds", {
          stockItemId,
          quantity,
          patientName,
          patientPhone,
          pin,
        }),
      // Both sides. opts: { status: requested|confirmed|collected|declined|cancelled|expired, page, limit }
      // → { pendingCount, holds, pagination }   (pharmacies never receive the code)
      list: (opts) => get("/holds" + query(opts)),
      cancel: (id) => post(`/holds/${id}/cancel`), // hospital
      accept: (id) => post(`/holds/${id}/accept`), // pharmacy: reserves the stock
      decline: (id, note) => post(`/holds/${id}/decline`, { note }), // pharmacy: note required
      collect: (id, code, pin, idChecked) =>
        post(`/holds/${id}/collect`, { code, pin, idChecked }), // pharmacy
    },

    /* ---------- staff (Staff page, org admin only) ---------- */
    staff: {
      list: () => get("/staff"),
      add: ({ name, email, password, phone, jobTitle }) =>
        post("/staff", { name, email, password, phone, jobTitle }),
      remove: (id) => request("DELETE", `/staff/${id}`),
    },
  };
})();
