import mongoose from "mongoose";

const holdSchema = new mongoose.Schema(
  {
    hospital: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organisation",
      required: true,
      index: true,
    },
    pharmacy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organisation",
      required: true,
      index: true,
    },
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    stockItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StockItem",
      required: true,
    },
    // Snapshot, so history stays right if the pharmacy edits or deletes the listing
    medicine: {
      genericName: String,
      brandName: String,
      strength: String,
      form: String,
      priceNaira: Number,
    },
    quantity: { type: Number, required: true, min: 1 },

    patientName: { type: String, required: true, trim: true },
    patientPhone: { type: String, trim: true, default: "" },

    code: { type: String, required: true, unique: true }, // shown to hospital, never to pharmacy
    pinHash: { type: String, required: true, select: false },
    failedAttempts: { type: Number, default: 0 },

    status: {
      type: String,
      enum: [
        "requested",
        "confirmed",
        "collected",
        "declined",
        "cancelled",
        "expired",
      ],
      default: "requested",
      index: true,
    },
    note: { type: String, trim: true, default: "" }, // pharmacy's reason when declining
    expiresAt: { type: Date, default: null }, // set when the pharmacy confirms the hold
    collectedAt: { type: Date, default: null },
    collectedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true },
);

export const HOLD_HOURS = 24;
export default mongoose.model("HoldRequest", holdSchema);
