import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      match: [/^\S+@\S+\.\S+$/, "Invalid email address"],
    },
    phone: { type: String, trim: true },
    jobTitle: { type: String, trim: true },
    password: { type: String, required: true }, // bcrypt hash only
    role: {
      type: String,
      required: true,
      enum: ["platform_admin", "org_admin", "org_staff"],
    },
    failedLogins: { type: Number, default: 0 },
    lockUntil: { type: Date, default: null },
    // null for platform admins (MedVault's own reviewers)
    organisation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organisation",
      default: null,
    },
  },
  { timestamps: true },
);

export default mongoose.model("User", userSchema);
