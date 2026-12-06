import Organisation from "../models/organisation.model.js";
import { saveFile, deleteFiles } from "../utils/files.js";

export async function getMyOrganisation(req, res) {
  try {
    const org = await Organisation.findById(req.user.organisation)
      .select("-documents.fileId -reviewChecklist -reviewedBy -cacNumber")
      .lean();

    if (!org)
      return res.status(404).json({ message: "Organisation not found" });

    // The three-step timeline from the screen: Submitted, Under review, Approved
    const timeline = [
      { step: "submitted", done: true, at: org.submittedAt },
      {
        step: "under_review",
        done: org.status !== "under_review" ? true : false,
        current: org.status === "under_review",
      },
      {
        step: "approved",
        done: org.status === "approved",
        at: org.status === "approved" ? org.reviewedAt : null,
      },
    ];

    res.json({ ...org, timeline });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Something went wrong" });
  }
}
const s = (v) => (typeof v === "string" ? v.trim() : "");

// Plain text fields anyone can change: body key -> path on the organisation
const COMMON_FIELDS = {
  name: "name",
  cacNumber: "cacNumber",
  phone: "phone",
  email: "email",
  street: "address.street",
  state: "address.state",
  lga: "address.lga",
};
const TYPE_FIELDS = {
  pharmacy: {
    pcnPremisesLicenceNumber: "pcnPremisesLicenceNumber",
    superintendentName: "superintendentPharmacist.name",
    superintendentPcnNumber: "superintendentPharmacist.pcnNumber",
  },
  hospital: {
    facilityType: "facilityType",
    facilityRegistrationNumber: "facilityRegistrationNumber",
    website: "website",
    medicalDirectorName: "medicalDirector.name",
    mdcnFolioNumber: "medicalDirector.mdcnFolioNumber",
  },
};
const FILE_KINDS = {
  pharmacy: {
    premisesLicence: "premises_licence",
    pharmacistLicence: "pharmacist_annual_licence",
  },
  hospital: {
    facilityCertificate: "facility_registration_certificate",
    mdcnLicence: "mdcn_licence",
  },
};
const EXPIRY_FIELD = {
  pharmacy: "licenceExpiry",
  hospital: "registrationExpiry",
};

export async function updateMyOrganisation(req, res) {
  const newIds = [];
  const oldIds = [];
  const fail = async (status, message) => {
    await deleteFiles(newIds);
    return res.status(status).json({ message });
  };
  try {
    if (req.user.role !== "org_admin")
      return fail(403, "Only the organisation admin can edit");

    const org = await Organisation.findById(req.user.organisation);
    if (!org) return fail(404, "Organisation not found");
    if (org.status !== "needs_info") {
      return fail(
        409,
        "You can only edit a submission when more info has been requested",
      );
    }

    const b = req.body;
    const fields = { ...COMMON_FIELDS, ...TYPE_FIELDS[org.type] };

    // Apply only the text fields that were sent (and are non-empty strings)
    for (const [key, fieldPath] of Object.entries(fields)) {
      const value = s(b[key]);
      if (!value) continue;
      if (key === "email" && !/^\S+@\S+\.\S+$/.test(value))
        return fail(400, "Organisation email is not valid");
      org.set(fieldPath, key === "email" ? value.toLowerCase() : value);
    }

    // New expiry date, if sent
    const expiryKey = EXPIRY_FIELD[org.type];
    if (s(b[expiryKey])) {
      const expiry = new Date(s(b[expiryKey]));
      if (Number.isNaN(expiry.getTime()))
        return fail(400, `${expiryKey} is not a valid date`);
      if (expiry <= new Date())
        return fail(400, "Expired licences cannot be approved");
      org.set(expiryKey, expiry);
    }

    // Replace documents: swap the record, remember the old file to delete after saving
    // Replace documents: save the new file, remember the old one to delete after saving
    for (const [field, kind] of Object.entries(FILE_KINDS[org.type])) {
      const f = req.files?.[field]?.[0]
      if (!f) continue
      const doc = org.documents.find((d) => d.kind === kind)
      if (!doc) continue

      const newId = await saveFile(f)
      newIds.push(newId)
      oldIds.push(doc.fileId)
      doc.fileId = newId
      doc.originalName = f.originalname
      doc.mimeType = f.mimetype
      doc.size = f.size
      doc.status = 'under_review'
    }

    // Back into the queue
    org.status = "under_review";
    org.submittedAt = new Date();
    org.reviewNote = "";
    org.reviewedBy = null;
    org.reviewedAt = null;
    org.reviewChecklist.forEach((item) => {
      item.checked = false;
    });
    await org.save();

    // Only delete the replaced files once the save worked
    await deleteFiles(oldIds);
    res.json({ id: org._id, status: org.status, submittedAt: org.submittedAt });
  } catch (err) {
    await deleteFiles(newIds);
    if (err.name === "ValidationError")
      return res.status(400).json({ message: err.message });
    console.error(err);
    res.status(500).json({ message: "Something went wrong" });
  }
}
