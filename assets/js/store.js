/* =========================================================
   MedVault – data layer
   Every page talks to MV.store only. Today it saves to
   localStorage; when MV.config.API_BASE is set it calls the
   Express API instead, so the pages don't need to change.

   API mode: every call goes through MV.api (api.js) and the
   answers are converted here into the shapes the pages already
   use, so the pages themselves don't care which mode is on.
   Money: pages use kobo, the backend uses naira (x100 / ÷100 here).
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

  /* ---------- backend <-> page shapes (API mode) ---------- */
  const DOC_KIND = {
    premises_licence: ["docPremises", "Premises licence"],
    pharmacist_annual_licence: ["docLead", "Pharmacist’s annual licence"],
    facility_registration_certificate: [
      "docPremises",
      "Facility registration certificate",
    ],
    mdcn_licence: ["docLead", "Medical director’s MDCN licence"],
  };
  const day = (d) => (d ? String(d).slice(0, 10) : "");
  const toKobo = (naira) => Math.round(Number(naira) * 100);
  const toNaira = (kobo) => Math.round(Number(kobo)) / 100;

  function fromApiOrg(o, { admin = false, full = true } = {}) {
    const ph = o.type === "pharmacy";
    const reviewer = o.reviewedBy && o.reviewedBy.name ? o.reviewedBy.name : "";
    const me = MV.auth && MV.auth.current ? MV.auth.current() : null;
    const history = [
      {
        status: "under_review",
        at: o.submittedAt,
        by: "Applicant",
        note: "Submitted for verification",
      },
    ];
    if (o.status !== "under_review" && o.reviewedAt)
      history.push({
        status: o.status,
        at: o.reviewedAt,
        by: reviewer || "Reviewer",
        note: o.reviewNote || "",
      });
    return {
      id: o._id,
      type: o.type,
      status: o.status,
      full,
      submittedAt: o.submittedAt,
      updatedAt: o.updatedAt || o.submittedAt,
      reviewNote: o.reviewNote || "",
      reviewedBy: reviewer,
      history,
      timeline: o.timeline,
      checklist: (o.reviewChecklist || [])
        .map((c, i) => (c.checked ? i : -1))
        .filter((i) => i >= 0),
      documents: (o.documents || []).map((d) => {
        const [key, label] = DOC_KIND[d.kind] || [d.kind, d.kind];
        return {
          id: d._id,
          key,
          label,
          name: d.originalName,
          size: d.size,
          type: d.mimeType,
          dataUrl: null,
          url: admin ? MV.api.admin.documentUrl(o._id, d._id) : null,
        };
      }),
      fields: {
        orgName: o.name,
        cac: o.cacNumber || "",
        phone: o.phone || "",
        email: o.email || "",
        website: o.website || "",
        address: (o.address && o.address.street) || "",
        state: (o.address && o.address.state) || "",
        lga: (o.address && o.address.lga) || "",
        facilityType: o.facilityType || "",
        licenceNo:
          (ph ? o.pcnPremisesLicenceNumber : o.facilityRegistrationNumber) ||
          "",
        licenceExpiry: day(ph ? o.licenceExpiry : o.registrationExpiry),
        leadName:
          (ph
            ? o.superintendentPharmacist && o.superintendentPharmacist.name
            : o.medicalDirector && o.medicalDirector.name) || "",
        leadRegNo:
          (ph
            ? o.superintendentPharmacist && o.superintendentPharmacist.pcnNumber
            : o.medicalDirector && o.medicalDirector.mdcnFolioNumber) || "",
        // The backend keeps the admin person on the user record, not the organisation.
        adminName: admin ? "" : me ? me.name : "",
        adminEmail: admin ? "" : me ? me.email : "",
        adminPhone: "",
        adminTitle: "",
      },
    };
  }

  // Page fields -> backend field names (registration and resubmission)
  function toApiFields(type, f) {
    const out = {
      name: f.orgName,
      cacNumber: f.cac,
      phone: f.phone,
      email: f.email,
      street: f.address,
      state: f.state,
      lga: f.lga,
    };
    if (type === "pharmacy")
      Object.assign(out, {
        pcnPremisesLicenceNumber: f.licenceNo,
        licenceExpiry: f.licenceExpiry,
        superintendentName: f.leadName,
        superintendentPcnNumber: f.leadRegNo,
      });
    else
      Object.assign(out, {
        facilityType: f.facilityType,
        facilityRegistrationNumber: f.licenceNo,
        registrationExpiry: f.licenceExpiry,
        website: f.website,
        medicalDirectorName: f.leadName,
        mdcnFolioNumber: f.leadRegNo,
      });
    return out;
  }
  function toApiFiles(type, files) {
    files = files || {};
    return type === "pharmacy"
      ? { premisesLicence: files.docPremises, pharmacistLicence: files.docLead }
      : { facilityCertificate: files.docPremises, mdcnLicence: files.docLead };
  }

  const fromApiItem = (i) => ({
    id: i.id,
    generic: i.genericName,
    brand: i.brandName || "",
    strength: i.strength,
    form: i.form,
    nafdac: i.nafdacNumber,
    expiry: day(i.batchExpiry),
    quantity: i.quantity,
    priceKobo: toKobo(i.priceNaira),
    confirmedAt: i.lastConfirmedAt,
  });
  function toApiItem(it) {
    const out = {};
    if (it.generic !== undefined) out.genericName = it.generic;
    if (it.brand !== undefined) out.brandName = it.brand;
    if (it.strength !== undefined) out.strength = it.strength;
    if (it.form !== undefined) out.form = it.form;
    if (it.nafdac !== undefined) out.nafdacNumber = it.nafdac;
    if (it.expiry !== undefined) out.batchExpiry = it.expiry;
    if (it.quantity !== undefined) out.quantity = it.quantity;
    if (it.priceKobo !== undefined) out.priceNaira = toNaira(it.priceKobo);
    return out;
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
    /* API mode: admin only. The backend lists by status, so ask for all four. */
    async list() {
      if (api()) {
        const all = await Promise.all(
          ["under_review", "needs_info", "approved", "rejected"].map((st) =>
            MV.api.admin.list(st),
          ),
        );
        return all
          .flatMap((r) => r.organisations)
          .map((o) => fromApiOrg(o, { admin: true, full: false }))
          .sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));
      }
      seed();
      return readAll().sort(
        (a, b) => new Date(b.submittedAt) - new Date(a.submittedAt),
      );
    },

    async get(id) {
      if (api()) {
        // An admin opens any application; everyone else only ever sees their own.
        const s = MV.auth.current(),
          asAdmin = !!s && s.role === "admin";
        try {
          return fromApiOrg(
            asAdmin
              ? await MV.api.admin.get(id)
              : await MV.api.organisation.me(),
            { admin: asAdmin },
          );
        } catch (e) {
          if (
            e.status === 401 ||
            e.status === 403 ||
            e.status === 404 ||
            e.status === 400
          )
            return null;
          throw e;
        }
      }
      seed();
      return readAll().find((o) => o.id === id) || null;
    },

    /* payload: { type, fields, documents:[{key,label,name,size,type,dataUrl}] }  files: { key: File } */
    async create(payload, files) {
      if (api()) {
        const t = payload.type,
          f = payload.fields;
        const fields = {
          ...toApiFields(t, f),
          adminName: f.adminName,
          adminEmail: f.adminEmail,
          adminPhone: f.adminPhone,
          adminJobTitle: f.adminTitle,
          password: payload.password,
          consent: "true",
        };
        const res = await MV.api.register[t](fields, toApiFiles(t, files));
        await MV.auth.refresh(false); // the backend already signed them in
        return {
          id: res.organisation.id,
          type: t,
          status: res.organisation.status,
          submittedAt: res.organisation.submittedAt,
          fields: f,
          documents: [],
        };
      }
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
      if (api()) {
        await MV.api.organisation.update(
          toApiFields(payload.type, payload.fields),
          toApiFiles(payload.type, files),
        );
        await MV.auth.refresh();
        return { id, type: payload.type, status: "under_review" };
      }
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
      if (api()) {
        // The backend wants one true/false per checklist item, in order.
        const ticks = MV.config.FORMS.pharmacy.checklist.map((_, i) =>
          (checklist || []).includes(i),
        );
        const call = {
          approved: "approve",
          needs_info: "requestInfo",
          rejected: "reject",
        }[status];
        return MV.api.admin[call](id, ticks, note || "");
      }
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

  /* A second approved pharmacy (Abuja) so the public search has something to compare. */
  function seedCrown() {
    return seedStock()
      .filter((_, i) => i % 2 === 0)
      .map((x, i) => ({
        ...x,
        id: itemId(),
        quantity: Math.round(x.quantity * 0.6),
        priceKobo: Math.round((x.priceKobo * 1.08) / 100) * 100,
        confirmedAt: new Date(
          Date.now() - (i % 4 === 3 ? 9 : (i % 3) + 0.5) * 3600e3,
        ).toISOString(),
      }));
  }

  MV.store.stock = {
    async list(orgId) {
      if (api()) {
        // the backend pages at 50, so collect every page
        const items = [];
        let page = 1,
          pages = 1;
        do {
          const r = await MV.api.stock.list({ page, limit: 50 });
          items.push(...r.items);
          pages = r.pagination.pages;
          page++;
        } while (page <= pages);
        return items.map(fromApiItem);
      }
      let list = readStock(orgId);
      if (!list) {
        list =
          orgId === "MV-GRN4FD"
            ? seedStock()
            : orgId === "MV-CRW2AB"
              ? seedCrown()
              : [];
        writeStock(orgId, list);
      }
      return list;
    },
    async add(orgId, item) {
      if (api()) return fromApiItem(await MV.api.stock.add(toApiItem(item)));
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
        return fromApiItem(await MV.api.stock.update(id, toApiItem(patch)));
      const list = await this.list(orgId);
      const i = list.findIndex((x) => x.id === id);
      if (i < 0) throw new Error("Medicine not found");
      list[i] = { ...list[i], ...patch, confirmedAt: new Date().toISOString() };
      writeStock(orgId, list);
      return list[i];
    },
    async remove(orgId, id) {
      if (api()) return MV.api.stock.remove(id);
      writeStock(
        orgId,
        (await this.list(orgId)).filter((x) => x.id !== id),
      );
      return { ok: true };
    },
    async confirmAll(orgId) {
      if (api()) return MV.api.stock.confirmAll();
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
      if (api()) {
        // rows were checked in the browser; send them as a CSV in the backend's format
        const cols = [
          "genericName",
          "brandName",
          "strength",
          "form",
          "nafdacNumber",
          "batchExpiry",
          "quantity",
          "priceNaira",
        ];
        const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
        const csv =
          cols.join(",") +
          "\n" +
          rows
            .map((r) => {
              const a = toApiItem(r);
              return cols.map((c) => q(a[c])).join(",");
            })
            .join("\n") +
          "\n";
        const r = await MV.api.stock.importCsv(
          new File([csv], "stock.csv", { type: "text/csv" }),
        );
        return { added: r.created, updated: r.updated };
      }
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

  /* =======================================================
     Public search and reservations ("holds")
     Search is public (no login). Reserving needs a hospital login.

     API mode: search uses GET /holds/search (hospital login needed, 2+ letters).
     Holds: the backend takes ONE medicine per hold, so a basket line becomes one
     POST /holds and each line gets its own pickup code.
     listing = { key, orgId, itemId, pharmacy:{name,address,lga,state,phone}, generic, brand, strength, form, nafdac, quantity, priceKobo, confirmedAt }
     hold status in the pages: pending (backend "requested") → ready ("confirmed") → collected,
     or declined | expired | cancelled.
     ======================================================= */
  const HOLDS = "mv:holds";
  const readHolds = () => {
    try {
      return JSON.parse(localStorage.getItem(HOLDS)) || [];
    } catch (e) {
      return [];
    }
  };
  const writeHolds = (list) =>
    localStorage.setItem(HOLDS, JSON.stringify(list));

  /* Uncollected reservations expire by themselves and give their stock back. */
  async function sweepHolds() {
    const holds = readHolds();
    let changed = false;
    for (const h of holds) {
      if (
        (h.status === "pending" || h.status === "ready") &&
        new Date(h.expiresAt) < new Date()
      ) {
        h.status = "expired";
        h.history.push({
          status: "expired",
          at: new Date().toISOString(),
          by: "System",
        });
        const list = await MV.store.stock.list(h.pharmacyId);
        h.items.forEach((it) => {
          const s = list.find((x) => x.id === it.itemId);
          if (s) s.quantity += it.quantity;
        });
        writeStock(h.pharmacyId, list);
        changed = true;
      }
    }
    if (changed) writeHolds(holds);
    return holds;
  }
  function holdCode() {
    const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789",
      bytes = crypto.getRandomValues(new Uint8Array(6));
    return [...bytes].map((b) => chars[b % chars.length]).join("");
  }

  /* API mode: remember recent search results so the basket can show them again after a reload. */
  const LC = "mv:listcache";
  const readListingCache = () => {
    try {
      return JSON.parse(localStorage.getItem(LC)) || {};
    } catch (e) {
      return {};
    }
  };
  function cacheListings(list) {
    try {
      const c = readListingCache();
      list.forEach((l) => {
        delete c[l.key];
        c[l.key] = l;
      });
      const keys = Object.keys(c);
      keys.slice(0, Math.max(0, keys.length - 300)).forEach((k) => delete c[k]);
      localStorage.setItem(LC, JSON.stringify(c));
    } catch (e) {}
  }
  const HOLD_STATUS = { requested: "pending", confirmed: "ready" };

  MV.store.market = {
    async search({ q = "", state = "", recent = false } = {}) {
      if (api()) {
        if (q.trim().length < 2)
          throw Object.assign(
            new Error(
              "Type at least 2 letters of the medicine name to search.",
            ),
            { status: 400, soft: true },
          );
        const rows = await MV.api.holds.search(q.trim());
        const stale = (MV.config.STALE_AFTER_HOURS || 8) * 3600e3;
        const out = rows
          .map((r) => ({
            key: r.pharmacy.id + ":" + r.stockItemId,
            orgId: r.pharmacy.id,
            itemId: r.stockItemId,
            pharmacy: {
              name: r.pharmacy.name,
              address: "",
              lga: r.pharmacy.lga || "",
              state: r.pharmacy.state || "",
              phone: r.pharmacy.phone || "",
            },
            generic: r.medicine.genericName,
            brand: r.medicine.brandName || "",
            strength: r.medicine.strength,
            form: r.medicine.form,
            nafdac: "",
            quantity: r.quantity,
            priceKobo: toKobo(r.priceNaira),
            confirmedAt: r.lastConfirmedAt,
          }))
          .filter(
            (l) =>
              (!state || l.pharmacy.state === state) &&
              (!recent || Date.now() - new Date(l.confirmedAt) <= stale),
          );
        cacheListings(out);
        return out;
      }
      seed();
      await sweepHolds();
      const needle = q.trim().toLowerCase(),
        out = [];
      for (const org of readAll().filter(
        (o) => o.type === "pharmacy" && o.status === "approved",
      )) {
        if (state && org.fields.state !== state) continue;
        const pharmacy = {
          name: org.fields.orgName,
          address: org.fields.address,
          lga: org.fields.lga,
          state: org.fields.state,
          phone: org.fields.phone,
        };
        for (const it of await MV.store.stock.list(org.id)) {
          if (
            it.quantity <= 0 ||
            new Date(it.expiry + "T23:59:59") < new Date()
          )
            continue; // expired or sold out: not shown
          if (recent && Date.now() - new Date(it.confirmedAt) > 6 * 3600e3)
            continue;
          if (
            needle &&
            !(it.generic + " " + it.brand + " " + it.nafdac)
              .toLowerCase()
              .includes(needle)
          )
            continue;
          out.push({
            key: org.id + ":" + it.id,
            orgId: org.id,
            itemId: it.id,
            pharmacy,
            ...it,
          });
        }
      }
      return out;
    },
    async byKeys(keys) {
      if (api()) {
        // the backend has no lookup by id, so use what the last searches returned
        const c = readListingCache();
        return keys.map((k) => c[k]).filter(Boolean);
      }
      const all = await this.search({});
      return all.filter((l) => keys.includes(l.key));
    },
  };

  MV.store.holds = {
    /* hospital: { orgId, name }.  pin is hashed here only in demo mode; the real backend hashes it. */
    async create({ pharmacyId, items, patient, pin, hospital }) {
      if (api()) {
        const cache = readListingCache(),
          made = [];
        try {
          for (const it of items) {
            const r = await MV.api.holds.create({
              stockItemId: it.itemId,
              quantity: it.quantity,
              patientName: patient.name,
              patientPhone: patient.phone,
              pin,
            });
            made.push({ r, it });
          }
        } catch (err) {
          // don't leave half a basket reserved
          for (const m of made) {
            try {
              await MV.api.holds.cancel(m.r.id);
            } catch (e) {}
          }
          throw err;
        }
        const lines = made.map(({ r, it }) => {
          const l = cache[pharmacyId + ":" + it.itemId] || {};
          return {
            itemId: it.itemId,
            generic: l.generic || "Medicine",
            brand: l.brand || "",
            strength: l.strength || "",
            form: l.form || "",
            quantity: it.quantity,
            priceKobo: l.priceKobo || 0,
            code: r.code,
            holdId: r.id,
          };
        });
        const ph = (cache[pharmacyId + ":" + items[0].itemId] || {})
          .pharmacy || {
          name: "Pharmacy",
          address: "",
          lga: "",
          state: "",
          phone: "",
        };
        return {
          id: made[0].r.id,
          code: made[0].r.code,
          codes: made.map((m) => m.r.code),
          status: "pending",
          pharmacy: ph,
          items: lines,
          patient,
          expiresAt: null,
        };
      }
      await sweepHolds();
      const stock = await MV.store.stock.list(pharmacyId),
        org = readAll().find((o) => o.id === pharmacyId);
      if (!org || org.status !== "approved")
        throw new Error("This pharmacy is not available right now.");
      const lines = items.map((r) => {
        const s = stock.find((x) => x.id === r.itemId);
        if (
          !s ||
          s.quantity <= 0 ||
          new Date(s.expiry + "T23:59:59") < new Date()
        )
          throw new Error("A medicine in your basket is no longer available.");
        if (r.quantity > s.quantity)
          throw new Error(
            "Only " +
              s.quantity +
              " of " +
              s.generic +
              " " +
              s.strength +
              " left.",
          );
        return { s, r };
      });
      lines.forEach(({ s, r }) => {
        s.quantity -= r.quantity;
      }); // reserved units come off the shelf count
      writeStock(pharmacyId, stock);
      const now = new Date();
      const hold = {
        id: "HD-" + holdCode(),
        code: holdCode(),
        pinHash: await MV.auth.hash(pin),
        status: "pending",
        pharmacyId,
        pharmacy: {
          name: org.fields.orgName,
          address: org.fields.address,
          lga: org.fields.lga,
          state: org.fields.state,
          phone: org.fields.phone,
        },
        hospitalId: hospital.orgId,
        hospitalName: hospital.name,
        patient,
        items: lines.map(({ s, r }) => ({
          itemId: s.id,
          generic: s.generic,
          brand: s.brand,
          strength: s.strength,
          form: s.form,
          quantity: r.quantity,
          priceKobo: s.priceKobo,
        })),
        createdAt: now.toISOString(),
        expiresAt: new Date(
          now.getTime() + MV.config.HOLD_HOURS * 3600e3,
        ).toISOString(),
        history: [
          { status: "pending", at: now.toISOString(), by: hospital.name },
        ],
      };
      const holds = readHolds();
      holds.unshift(hold);
      writeHolds(holds);
      return hold;
    },
    async mine(hospitalId) {
      if (api()) {
        const r = await MV.api.holds.list({ limit: 50 });
        return r.holds.map((h) => ({
          id: h._id,
          code: h.code,
          status: HOLD_STATUS[h.status] || h.status,
          pharmacy: {
            name: (h.pharmacy && h.pharmacy.name) || "Pharmacy",
            phone: (h.pharmacy && h.pharmacy.phone) || "",
          },
          patient: { name: h.patientName, phone: h.patientPhone },
          items: [
            {
              generic: h.medicine.genericName,
              brand: h.medicine.brandName,
              strength: h.medicine.strength,
              form: h.medicine.form,
              quantity: h.quantity,
              priceKobo: toKobo(h.medicine.priceNaira),
            },
          ],
          createdAt: h.createdAt,
          expiresAt: h.expiresAt,
        }));
      }
      return (await sweepHolds()).filter((h) => h.hospitalId === hospitalId);
    },
  };
})();
