/* =========================================================
   MedVault – data layer
   Every page talks to MV.store only. Today it saves to
   localStorage; when MV.config.API_BASE is set it calls the
   Express API instead, so the pages don't need to change.

   Expected API (for the backend team):
     POST  /organizations               multipart/form-data → created organisation
     GET   /organizations               → [organisation]
     GET   /organizations/:id           → organisation
     PUT   /organizations/:id           multipart/form-data (resubmission)
     PATCH /organizations/:id/verification   { status, note, checklist }

   Pharmacy stock (needs a signed-in pharmacy account):
     GET    /organizations/:id/stock               → [item]
     POST   /organizations/:id/stock               item → created item
     PATCH  /organizations/:id/stock/:itemId       { quantity?, priceKobo?, ... } → item (also sets confirmedAt)
     DELETE /organizations/:id/stock/:itemId
     POST   /organizations/:id/stock/confirm-all   → { confirmed: n }
     POST   /organizations/:id/stock/import        { rows:[item] } → { added, updated }
   item = { id, generic, brand, strength, form, nafdac, expiry, quantity, priceKobo, confirmedAt }
   Money is always stored in kobo (₦1 = 100 kobo) to avoid rounding errors.
   ========================================================= */
(function () {
  const KEY = "mv:organizations";
  const api = () => MV.config.API_BASE;

  /* ---------- localStorage helpers ---------- */
  function readAll() {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || [];
    } catch (e) {
      return [];
    }
  }
  function writeAll(list) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
    } catch (e) {
      // Usually the 5 MB browser quota. Retry without file previews.
      const slim = list.map((o) => ({
        ...o,
        documents: o.documents.map((d) => ({ ...d, dataUrl: null })),
      }));
      localStorage.setItem(KEY, JSON.stringify(slim));
    }
  }
  function newId() {
    const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    let s = "MV-";
    for (let i = 0; i < 6; i++)
      s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  }

  /* ---------- fetch helper ---------- */
  async function request(path, options = {}) {
    const res = await fetch(api() + path, {
      credentials: "include",
      ...options,
    });
    if (!res.ok) {
      let msg = "Request failed (" + res.status + ")";
      try {
        const body = await res.json();
        if (body.message) msg = body.message;
      } catch (e) {}
      throw new Error(msg);
    }
    return res.json();
  }
  function toFormData(payload, files) {
    const fd = new FormData();
    fd.append("data", JSON.stringify(payload));
    Object.entries(files || {}).forEach(
      ([key, file]) => file && fd.append(key, file),
    );
    return fd;
  }

  /* ---------- demo data so the admin queue isn't empty ---------- */
  function seedBase() {
    if (localStorage.getItem("mv:seeded")) return;
    const hoursAgo = (h) => new Date(Date.now() - h * 3600e3).toISOString();
    const doc = (key, label, name, size) => ({
      key,
      label,
      name,
      size,
      type: name.endsWith(".pdf") ? "application/pdf" : "image/jpeg",
      dataUrl: null,
    });
    const base = (o) => ({
      checklist: [],
      reviewNote: "",
      reviewedBy: null,
      history: [
        {
          status: "under_review",
          at: o.submittedAt,
          by: "Applicant",
          note: "Submitted for verification",
        },
      ],
      updatedAt: o.submittedAt,
      ...o,
    });
    const demo = [
      base({
        id: "MV-BAY7SH",
        type: "hospital",
        status: "under_review",
        submittedAt: hoursAgo(5),
        fields: {
          orgName: "Bayside Specialist Hospital",
          facilityType: "Private hospital",
          cac: "RC 884213",
          phone: "0803 555 0192",
          email: "info@baysidehospital.ng",
          website: "www.baysidehospital.ng",
          address: "4 Stadium Road",
          state: "Rivers",
          lga: "Obio/Akpor",
          licenceNo: "RSMOH/HF/0789",
          licenceExpiry: "2027-06-30",
          leadName: "Dr. Tamuno Briggs",
          leadRegNo: "MDCN/R/34567",
          adminName: "Ibiere West",
          adminEmail: "ibiere@baysidehospital.ng",
          adminPhone: "0809 222 3141",
          adminTitle: "Hospital administrator",
        },
        documents: [
          doc(
            "docPremises",
            "Facility registration certificate",
            "facility-certificate.pdf",
            1450000,
          ),
          doc(
            "docLead",
            "Medical director’s MDCN licence",
            "mdcn-licence.jpg",
            690000,
          ),
        ],
      }),
      base({
        id: "MV-LKM3PL",
        type: "pharmacy",
        status: "needs_info",
        submittedAt: hoursAgo(26),
        reviewNote:
          "The premises licence upload is blurred. Please upload a clearer scan.",
        reviewedBy: "Kemi A.",
        fields: {
          orgName: "Lekki MedPlus",
          cac: "RC 1290034",
          phone: "0812 400 7781",
          email: "hello@lekkimedplus.ng",
          address: "22 Admiralty Way, Lekki Phase 1",
          state: "Lagos",
          lga: "Eti-Osa",
          licenceNo: "PCN/PL/045521",
          licenceExpiry: "2026-12-31",
          leadName: "Pharm. Bola Adeyemi",
          leadRegNo: "PCN/039912",
          adminName: "Bola Adeyemi",
          adminEmail: "bola@lekkimedplus.ng",
          adminPhone: "0812 400 7781",
          adminTitle: "Superintendent pharmacist",
        },
        documents: [
          doc("docPremises", "Premises licence", "premises.jpg", 420000),
          doc(
            "docLead",
            "Pharmacist’s annual licence",
            "annual-licence.pdf",
            980000,
          ),
        ],
      }),
      base({
        id: "MV-UNC9EN",
        type: "hospital",
        status: "under_review",
        submittedAt: hoursAgo(30),
        fields: {
          orgName: "Unity Clinic",
          facilityType: "Clinic",
          cac: "BN 3302114",
          phone: "0703 118 4420",
          email: "care@unityclinic.ng",
          website: "",
          address: "9 Ogui Road",
          state: "Enugu",
          lga: "Enugu North",
          licenceNo: "ENMOH/HF/2231",
          licenceExpiry: "2025-09-30",
          leadName: "Dr. Ngozi Eze",
          leadRegNo: "MDCN/R/51209",
          adminName: "Chika Nnaji",
          adminEmail: "chika@unityclinic.ng",
          adminPhone: "0703 118 4420",
          adminTitle: "Practice manager",
        },
        documents: [
          doc(
            "docPremises",
            "Facility registration certificate",
            "registration.pdf",
            1100000,
          ),
          doc("docLead", "Medical director’s MDCN licence", "mdcn.pdf", 760000),
        ],
      }),
      base({
        id: "MV-CRW2AB",
        type: "pharmacy",
        status: "approved",
        submittedAt: hoursAgo(72),
        reviewedBy: "Kemi A.",
        fields: {
          orgName: "Crown Pharmacy",
          cac: "RC 774120",
          phone: "0905 661 2208",
          email: "orders@crownpharmacy.ng",
          address: "Plot 14, Aminu Kano Crescent, Wuse 2",
          state: "FCT (Abuja)",
          lga: "AMAC",
          licenceNo: "PCN/PL/031177",
          licenceExpiry: "2027-03-31",
          leadName: "Pharm. Musa Bello",
          leadRegNo: "PCN/027741",
          adminName: "Musa Bello",
          adminEmail: "musa@crownpharmacy.ng",
          adminPhone: "0905 661 2208",
          adminTitle: "Director",
        },
        documents: [
          doc(
            "docPremises",
            "Premises licence",
            "premises-licence.pdf",
            1300000,
          ),
          doc("docLead", "Pharmacist’s annual licence", "annual.pdf", 870000),
        ],
      }),
    ];
    demo[1].history.push({
      status: "needs_info",
      at: hoursAgo(20),
      by: "Kemi A.",
      note: demo[1].reviewNote,
    });
    demo[3].history.push({
      status: "approved",
      at: hoursAgo(50),
      by: "Kemi A.",
      note: "",
    });
    writeAll([...readAll(), ...demo]);
    localStorage.setItem("mv:seeded", "1");
  }

  /* Adds the demo pharmacy that the stock page uses (also for browsers that were seeded earlier). */
  function seed() {
    seedBase();
    const list = readAll();
    if (list.some((o) => o.id === "MV-GRN4FD")) return;
    const at = new Date(Date.now() - 96 * 3600e3).toISOString();
    list.push({
      id: "MV-GRN4FD",
      type: "pharmacy",
      status: "approved",
      submittedAt: at,
      updatedAt: at,
      reviewedBy: "Kemi A.",
      reviewNote: "",
      checklist: [],
      history: [
        {
          status: "under_review",
          at,
          by: "Applicant",
          note: "Submitted for verification",
        },
        { status: "approved", at, by: "Kemi A.", note: "" },
      ],
      fields: {
        orgName: "Greenfield Pharmacy",
        cac: "RC 662910",
        phone: "0803 777 1204",
        email: "hello@greenfieldpharmacy.ng",
        address: "31 Aba Road, GRA Phase 2",
        state: "Rivers",
        lga: "Port Harcourt",
        licenceNo: "PCN/PL/052214",
        licenceExpiry: "2027-08-31",
        leadName: "Pharm. Amaka Obi",
        leadRegNo: "PCN/041873",
        adminName: "Amaka Obi",
        adminEmail: "ao@greenfieldpharmacy.ng",
        adminPhone: "0803 777 1204",
        adminTitle: "Superintendent pharmacist",
      },
      documents: [],
    });
    writeAll(list);
  }

  MV.store = {
    async list() {
      if (api()) return request("/organizations");
      seed();
      return readAll().sort(
        (a, b) => new Date(b.submittedAt) - new Date(a.submittedAt),
      );
    },

    async get(id) {
      if (api()) return request("/organizations/" + encodeURIComponent(id));
      seed();
      return readAll().find((o) => o.id === id) || null;
    },

    /* payload: { type, fields, documents:[{key,label,name,size,type,dataUrl}] }  files: { key: File } */
    async create(payload, files) {
      if (api())
        return request("/organizations", {
          method: "POST",
          body: toFormData(payload, files),
        });
      const now = new Date().toISOString();
      const org = {
        id: newId(),
        status: "under_review",
        submittedAt: now,
        updatedAt: now,
        checklist: [],
        reviewNote: "",
        reviewedBy: null,
        history: [
          {
            status: "under_review",
            at: now,
            by: "Applicant",
            note: "Submitted for verification",
          },
        ],
        ...payload,
      };
      const list = readAll();
      list.push(org);
      writeAll(list);
      return org;
    },

    /* Applicant resubmits after "needs info" (or edits while under review). */
    async resubmit(id, payload, files) {
      if (api())
        return request("/organizations/" + encodeURIComponent(id), {
          method: "PUT",
          body: toFormData(payload, files),
        });
      const list = readAll();
      const i = list.findIndex((o) => o.id === id);
      if (i < 0) throw new Error("Registration not found");
      const now = new Date().toISOString();
      list[i] = {
        ...list[i],
        ...payload,
        status: "under_review",
        updatedAt: now,
        checklist: [],
      };
      list[i].history.push({
        status: "under_review",
        at: now,
        by: "Applicant",
        note: "Updated and resubmitted",
      });
      writeAll(list);
      return list[i];
    },

    /* Admin decision: status = approved | needs_info | rejected */
    async review(id, { status, note, checklist, reviewer }) {
      if (api())
        return request(
          "/organizations/" + encodeURIComponent(id) + "/verification",
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status, note, checklist }),
          },
        );
      const list = readAll();
      const i = list.findIndex((o) => o.id === id);
      if (i < 0) throw new Error("Registration not found");
      const now = new Date().toISOString();
      list[i] = {
        ...list[i],
        status,
        reviewNote: note || "",
        checklist,
        reviewedBy: reviewer,
        updatedAt: now,
      };
      list[i].history.push({ status, at: now, by: reviewer, note: note || "" });
      writeAll(list);
      return list[i];
    },

    /* Demo only: wipe localStorage data and re-seed. */
    resetDemo() {
      localStorage.removeItem(KEY);
      localStorage.removeItem("mv:seeded");
      localStorage.removeItem("mv:lastId");
    },
  };

  /* =======================================================
     Pharmacy stock
     ======================================================= */
  const stockKey = (orgId) => "mv:stock:" + orgId;
  const readStock = (orgId) => {
    try {
      return JSON.parse(localStorage.getItem(stockKey(orgId)));
    } catch (e) {
      return null;
    }
  };
  const writeStock = (orgId, list) =>
    localStorage.setItem(stockKey(orgId), JSON.stringify(list));
  const itemId = () =>
    "it" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const sameMedicine = (a, b) =>
    (a.nafdac || "").toLowerCase() === (b.nafdac || "").toLowerCase() &&
    a.strength.toLowerCase() === b.strength.toLowerCase() &&
    a.form.toLowerCase() === b.form.toLowerCase();

  function seedStock() {
    const m = (
      generic,
      brand,
      strength,
      form,
      nafdac,
      quantity,
      naira,
      hoursAgo,
    ) => ({
      id: itemId(),
      generic,
      brand,
      strength,
      form,
      nafdac,
      quantity,
      priceKobo: Math.round(naira * 100),
      expiry:
        "2027-" +
        String(1 + ((nafdac.length + quantity) % 12)).padStart(2, "0") +
        "-28",
      confirmedAt: new Date(Date.now() - hoursAgo * 3600e3).toISOString(),
    });
    return [
      m("Riluzole", "Rilutek", "50 mg", "Tablet", "A4-1234", 12, 48000, 0.1),
      m(
        "Levetiracetam",
        "Keppra",
        "500 mg",
        "Tablet",
        "A4-2210",
        86,
        6500,
        0.2,
      ),
      m(
        "Carbamazepine",
        "Tegretol",
        "200 mg",
        "Tablet",
        "A4-0987",
        140,
        1800,
        1,
      ),
      m(
        "Sodium valproate",
        "Epilim",
        "200 mg",
        "Tablet",
        "A4-3341",
        60,
        3200,
        2,
      ),
      m("Baclofen", "Lioresal", "10 mg", "Tablet", "A4-1175", 4, 2400, 0.5),
      m(
        "Pyridostigmine",
        "Mestinon",
        "60 mg",
        "Tablet",
        "B1-0412",
        18,
        9800,
        3,
      ),
      m(
        "Levodopa/Carbidopa",
        "Sinemet",
        "250/25 mg",
        "Tablet",
        "A4-5520",
        30,
        14500,
        11,
      ),
      m("Amlodipine", "Norvasc", "5 mg", "Tablet", "A4-0121", 320, 900, 1),
      m("Lisinopril", "Zestril", "10 mg", "Tablet", "A4-0344", 210, 1100, 4),
      m("Losartan", "Cozaar", "50 mg", "Tablet", "A4-0777", 175, 1500, 2),
      m("Metformin", "Glucophage", "500 mg", "Tablet", "A4-0050", 600, 600, 1),
      m("Glibenclamide", "Daonil", "5 mg", "Tablet", "A4-0099", 260, 500, 8),
      m(
        "Insulin glargine",
        "Lantus",
        "100 IU/ml",
        "Injection",
        "B1-3320",
        6,
        22500,
        1,
      ),
      m(
        "Insulin aspart",
        "NovoRapid",
        "100 IU/ml",
        "Injection",
        "B1-3321",
        0,
        19800,
        20,
      ),
      m("Salbutamol", "Ventolin", "100 mcg", "Inhaler", "A4-1500", 44, 3200, 2),
      m(
        "Budesonide",
        "Pulmicort",
        "200 mcg",
        "Inhaler",
        "A4-1501",
        9,
        11500,
        5,
      ),
      m(
        "Amoxicillin/Clavulanate",
        "Augmentin",
        "625 mg",
        "Tablet",
        "A4-0610",
        280,
        4200,
        1,
      ),
      m("Ceftriaxone", "Rocephin", "1 g", "Injection", "A4-0702", 95, 2800, 3),
      m(
        "Ciprofloxacin",
        "Ciprobay",
        "500 mg",
        "Tablet",
        "A4-0655",
        190,
        2100,
        6,
      ),
      m(
        "Artemether/Lumefantrine",
        "Coartem",
        "80/480 mg",
        "Tablet",
        "A4-0802",
        500,
        2500,
        1,
      ),
      m("Paracetamol", "Panadol", "500 mg", "Tablet", "A4-0010", 1200, 300, 2),
      m("Ibuprofen", "Brufen", "400 mg", "Tablet", "A4-0021", 800, 450, 14),
      m("Diclofenac", "Voltaren", "50 mg", "Tablet", "A4-0033", 410, 700, 2),
      m("Omeprazole", "Losec", "20 mg", "Capsule", "A4-0901", 330, 1200, 3),
      m("Esomeprazole", "Nexium", "40 mg", "Tablet", "A4-0902", 0, 3800, 30),
      m("Atorvastatin", "Lipitor", "20 mg", "Tablet", "A4-0450", 150, 3000, 1),
      m("Warfarin", "Marevan", "5 mg", "Tablet", "A4-0460", 3, 2700, 12),
      m("Furosemide", "Lasix", "40 mg", "Tablet", "A4-0470", 220, 600, 2),
      m(
        "Prednisolone",
        "Deltacortril",
        "5 mg",
        "Tablet",
        "A4-0480",
        140,
        800,
        9,
      ),
      m(
        "Hydrocortisone",
        "Solu-Cortef",
        "100 mg",
        "Injection",
        "B1-0490",
        0,
        4500,
        40,
      ),
      m("Salbutamol", "Ventolin", "2 mg/5 ml", "Syrup", "A4-1502", 25, 1800, 1),
      m("Zinc sulphate", "Zincovit", "20 mg", "Tablet", "A4-0820", 380, 400, 2),
      m(
        "Oral rehydration salts",
        "ORS",
        "20.5 g",
        "Sachet",
        "A4-0830",
        750,
        200,
        1,
      ),
      m("Clotrimazole", "Canesten", "1%", "Cream", "A4-0840", 70, 1500, 7),
      m("Gentamicin", "Garamycin", "0.3%", "Drops", "A4-0850", 8, 900, 1),
    ];
  }

  MV.store.stock = {
    async list(orgId) {
      if (api())
        return request(
          "/organizations/" + encodeURIComponent(orgId) + "/stock",
        );
      let list = readStock(orgId);
      if (!list) {
        list = orgId === "MV-GRN4FD" ? seedStock() : [];
        writeStock(orgId, list);
      }
      return list;
    },
    async add(orgId, item) {
      if (api())
        return request(
          "/organizations/" + encodeURIComponent(orgId) + "/stock",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(item),
          },
        );
      const list = await this.list(orgId);
      const created = {
        ...item,
        id: itemId(),
        confirmedAt: new Date().toISOString(),
      };
      const dup = list.findIndex((x) => sameMedicine(x, created));
      if (dup >= 0) list[dup] = { ...list[dup], ...created, id: list[dup].id };
      else list.unshift(created);
      writeStock(orgId, list);
      return created;
    },
    /* Changing quantity or price counts as confirming the listing. */
    async update(orgId, id, patch) {
      if (api())
        return request(
          "/organizations/" +
            encodeURIComponent(orgId) +
            "/stock/" +
            encodeURIComponent(id),
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(patch),
          },
        );
      const list = await this.list(orgId);
      const i = list.findIndex((x) => x.id === id);
      if (i < 0) throw new Error("Medicine not found");
      list[i] = { ...list[i], ...patch, confirmedAt: new Date().toISOString() };
      writeStock(orgId, list);
      return list[i];
    },
    async remove(orgId, id) {
      if (api())
        return request(
          "/organizations/" +
            encodeURIComponent(orgId) +
            "/stock/" +
            encodeURIComponent(id),
          { method: "DELETE" },
        );
      writeStock(
        orgId,
        (await this.list(orgId)).filter((x) => x.id !== id),
      );
      return { ok: true };
    },
    async confirmAll(orgId) {
      if (api())
        return request(
          "/organizations/" + encodeURIComponent(orgId) + "/stock/confirm-all",
          { method: "POST" },
        );
      const now = new Date().toISOString();
      const list = (await this.list(orgId)).map((x) => ({
        ...x,
        confirmedAt: now,
      }));
      writeStock(orgId, list);
      return { confirmed: list.length };
    },
    /* rows: validated items. A row matching an existing medicine (NAFDAC no. + strength + form) updates it. */
    async importRows(orgId, rows) {
      if (api())
        return request(
          "/organizations/" + encodeURIComponent(orgId) + "/stock/import",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ rows }),
          },
        );
      const list = await this.list(orgId);
      const now = new Date().toISOString();
      let added = 0,
        updated = 0;
      rows.forEach((r) => {
        const i = list.findIndex((x) => sameMedicine(x, r));
        if (i >= 0) {
          list[i] = { ...list[i], ...r, id: list[i].id, confirmedAt: now };
          updated++;
        } else {
          list.push({ ...r, id: itemId(), confirmedAt: now });
          added++;
        }
      });
      writeStock(orgId, list);
      return { added, updated };
    },
    sameMedicine,
  };
})();
