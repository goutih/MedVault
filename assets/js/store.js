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
  function seed() {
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
})();
