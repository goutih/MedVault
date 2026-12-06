import mongoose from "mongoose";

const isPharmacy = function () {
  return this.type === "pharmacy";
};
const isHospital = function () {
  return this.type === "hospital";
};

const documentSchema = new mongoose.Schema(
  {
    kind: {
      type: String,
      required: true,
      enum: [
        "premises_licence",
        "pharmacist_annual_licence",
        "facility_registration_certificate",
        "mdcn_licence",
      ],
    },
    originalName: { type: String, required: true },
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "File",
      required: true,
    },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true }, // bytes
    status: {
      type: String,
      enum: ["under_review", "approved", "rejected"],
      default: "under_review",
    },
  },
  { timestamps: true },
);

const checklistItemSchema = new mongoose.Schema(
  {
    label: { type: String, required: true },
    checked: { type: Boolean, default: false },
  },
  { _id: false },
);

const organisationSchema = new mongoose.Schema(
  {
    type: { type: String, required: true, enum: ["hospital", "pharmacy"] },

    // Shared details
    name: { type: String, required: true, trim: true },
    cacNumber: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    website: { type: String, trim: true }, // hospital only, optional
    address: {
      street: { type: String, required: true, trim: true },
      state: { type: String, required: true, trim: true },
      lga: { type: String, required: true, trim: true },
    },

    // Pharmacy licences
    pcnPremisesLicenceNumber: {
      type: String,
      trim: true,
      required: isPharmacy,
    },
    licenceExpiry: { type: Date, required: isPharmacy },
    superintendentPharmacist: {
      name: { type: String, trim: true, required: isPharmacy },
      pcnNumber: { type: String, trim: true, required: isPharmacy },
    },

    // Hospital licences
    facilityType: { type: String, trim: true, required: isHospital }, // e.g. Private hospital
    facilityRegistrationNumber: {
      type: String,
      trim: true,
      required: isHospital,
    },
    registrationExpiry: { type: Date, required: isHospital },
    medicalDirector: {
      name: { type: String, trim: true, required: isHospital },
      mdcnFolioNumber: { type: String, trim: true, required: isHospital },
    },

    documents: [documentSchema],

    // Verification workflow
    status: {
      type: String,
      enum: ["under_review", "needs_info", "approved", "rejected"],
      default: "under_review",
    },
    submittedAt: { type: Date, default: Date.now },
    consentAt: { type: Date, required: true }, // the "I confirm these details..." checkbox
    reviewChecklist: [checklistItemSchema],
    reviewNote: { type: String, trim: true }, // "Note to applicant"
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

organisationSchema.index({ status: 1, submittedAt: -1 }); // fast queue tabs

export default mongoose.model("Organisation", organisationSchema);
