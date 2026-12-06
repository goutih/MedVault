import "dotenv/config";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import User from "./models/user.model.js";

const admin = {
  name: "Kemi Adeyemi",
  email: "kemi@medvault.ng",
  role: "platform_admin",
  password: "kempass123!",
};

await mongoose.connect(process.env.MONGO_URI);

const exists = await User.findOne({ email: admin.email });
if (exists) {
  console.log("Skipped (already exists):", admin.email);
} else {
  await User.create({
    ...admin,
    password: await bcrypt.hash(admin.password, 10),
  });
  console.log("Created:", admin.email);
}

await mongoose.disconnect();
