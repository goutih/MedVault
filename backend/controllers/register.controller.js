import bcrypt from "bcryptjs";
import User from "../models/user.model.js";
import Organisation from "../models/organisation.model.js";
import { setAuthCookie, publicUser } from "../utils/token.js";
import { saveFile, deleteFiles } from "../utils/files.js";

// Anything that isn't a string becomes '' (blocks NoSQL injection)
const s = (v) => (typeof v === "string" ? v.trim() : "");
const EMAIL = /^\S+@\S+\.\S+$/;

const COMMON_REQUIRED = [
  "name",
  "cacNumber",
  "phone",
  "email",
  "street",
  "state",
  "lga",
  "adminName",
  "adminEmail",
  "adminPhone",
  "adminJobTitle",
  "password",
];

// Only what differs between the two types
const CONFIG = {
  pharmacy: {
    files: {
      premisesLicence: "premises_licence",
      pharmacistLicence: "pharmacist_annual_licence",
    },
    required: [
      "pcnPremisesLicenceNumber",
      "licenceExpiry",
      "superintendentName",
      "superintendentPcnNumber",
    ],
    expiryField: "licenceExpiry",
    build: (b, expiry) => ({
      pcnPremisesLicenceNumber: s(b.pcnPremisesLicenceNumber),
      licenceExpiry: expiry,
      superintendentPharmacist: {
        name: s(b.superintendentName),
        pcnNumber: s(b.superintendentPcnNumber),
      },
    }),
    checklist: [
      "Premises licence number found on the PCN register",
      "Licence has not expired",
      "Superintendent pharmacist matches the PCN register",
      "Uploaded documents are readable and match the details entered",
    ],
  },
  hospital: {
    files: {
      facilityCertificate: "facility_registration_certificate",
      mdcnLicence: "mdcn_licence",
    },
    required: [
      "facilityType",
      "facilityRegistrationNumber",
      "registrationExpiry",
      "medicalDirectorName",
      "mdcnFolioNumber",
    ],
    expiryField: "registrationExpiry",
    build: (b, expiry) => ({
      facilityType: s(b.facilityType),
      facilityRegistrationNumber: s(b.facilityRegistrationNumber),
      registrationExpiry: expiry,
      website: s(b.website),
      medicalDirector: {
        name: s(b.medicalDirectorName),
        mdcnFolioNumber: s(b.mdcnFolioNumber),
      },
    }),
    checklist: [
      "Facility registration number found on the State Ministry of Health register",
      "Registration has not expired",
      "Medical director matches the MDCN register",
      "Uploaded documents are readable and match the details entered",
    ],
  },
};

function makeRegisterHandler(type) {
  const cfg = CONFIG[type];

  return async function (req, res) {
    const savedIds = [];
    const fail = (status, message) => res.status(status).json({ message });

    let org = null;
    try {
      const b = req.body;

      for (const k of [...COMMON_REQUIRED, ...cfg.required]) {
        if (!s(b[k])) return fail(400, `${k} is required`);
      }
      if (!EMAIL.test(s(b.email)))
        return fail(400, "Organisation email is not valid");
      if (!EMAIL.test(s(b.adminEmail)))
        return fail(400, "Admin email is not valid");
      if (s(b.password).length < 8)
        return fail(400, "Password must be at least 8 characters");
      if (s(b.consent) !== "true")
        return fail(400, "You must confirm the details to submit");

      const expiry = new Date(s(b[cfg.expiryField]));
      if (Number.isNaN(expiry.getTime()))
        return fail(400, `${cfg.expiryField} is not a valid date`);
      if (expiry <= new Date())
        return fail(400, "Expired licences cannot be approved");

      for (const field of Object.keys(cfg.files)) {
        if (!req.files?.[field]?.[0])
          return fail(400, `${field} document is required`);
      }

      const adminEmail = s(b.adminEmail).toLowerCase();
      if (await User.exists({ email: adminEmail })) {
        return fail(409, "An account with this admin email already exists");
      }

      const documents = [];
      for (const [field, kind] of Object.entries(cfg.files)) {
        const f = req.files[field][0];
        const fileId = await saveFile(f);
        savedIds.push(fileId);
        documents.push({
          kind,
          originalName: f.originalname,
          fileId,
          mimeType: f.mimetype,
          size: f.size,
        });
      }

      org = await Organisation.create({
        type,
        name: s(b.name),
        cacNumber: s(b.cacNumber),
        phone: s(b.phone),
        email: s(b.email).toLowerCase(),
        address: { street: s(b.street), state: s(b.state), lga: s(b.lga) },
        ...cfg.build(b, expiry),
        documents,
        consentAt: new Date(),
        reviewChecklist: cfg.checklist.map((label) => ({ label })),
      });

      const user = await User.create({
        name: s(b.adminName),
        email: adminEmail,
        phone: s(b.adminPhone),
        jobTitle: s(b.adminJobTitle),
        password: await bcrypt.hash(s(b.password), 10),
        role: "org_admin",
        organisation: org._id,
      });

      setAuthCookie(res, user);
      res.status(201).json({
        user: publicUser(user),
        organisation: {
          id: org._id,
          name: org.name,
          type: org.type,
          status: org.status,
          submittedAt: org.submittedAt,
        },
      });
    } catch (err) {
      // Local Mongo has no transactions, so undo by hand
      if (org) await Organisation.deleteOne({ _id: org._id }).catch(() => {});
      await deleteFiles(savedIds);
      if (err.name === "ValidationError")
        return res.status(400).json({ message: err.message });
      console.error(err);
      res.status(500).json({ message: "Something went wrong" });
    }
  };
}

export const registerPharmacy = makeRegisterHandler("pharmacy");
export const registerHospital = makeRegisterHandler("hospital");
