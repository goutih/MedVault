import mongoose from "mongoose";

const stockItemSchema = new mongoose.Schema(
  {
    organisation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organisation",
      required: true,
      index: true,
    },

    genericName: { type: String, required: true, trim: true },
    brandName: { type: String, trim: true, default: "" },
    strength: { type: String, required: true, trim: true }, // "50 mg", "100 IU/mL"
    form: { type: String, required: true, trim: true }, // Tablet, Capsule, Injection...
    nafdacNumber: { type: String, required: true, trim: true },
    batchExpiry: { type: Date, required: true },

    quantity: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isInteger,
    },
    priceNaira: { type: Number, required: true, min: 0 },

    // "Verified 6 min ago" on the screen
    lastConfirmedAt: { type: Date, default: Date.now },

    // Lowercased generic|brand|strength|form, so CSV import can find "update existing"
    matchKey: { type: String, required: true },
  },
  { timestamps: true },
);

stockItemSchema.pre("validate", function (next) {
  this.matchKey = [this.genericName, this.brandName, this.strength, this.form]
    .map((v) => (v || "").trim().toLowerCase())
    .join("|");
  next();
});

// One listing per medicine per pharmacy
stockItemSchema.index({ organisation: 1, matchKey: 1 }, { unique: true });
// Search by brand or generic name
stockItemSchema.index({ genericName: "text", brandName: "text" });

export const LOW_STOCK_AT = 5;
export const STALE_AFTER_HOURS = 8;

export default mongoose.model("StockItem", stockItemSchema);
