import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import User from "../models/user.model.js";

const s = (v) => (typeof v === "string" ? v.trim() : "");

export async function listStaff(req, res) {
  const users = await User.find({ organisation: req.user.organisation })
    .select('name email phone jobTitle role createdAt lockUntil')
    .lean()

  const now = new Date()
  res.json(
    users.map(({ lockUntil, ...u }) => ({
      ...u,
      locked: !!(lockUntil && lockUntil > now),
      lockUntil: lockUntil && lockUntil > now ? lockUntil : null,
    }))
  )
}

export async function addStaff(req, res) {
  try {
    const b = req.body;
    for (const k of ["name", "email", "password"])
      if (!s(b[k]))
        return res.status(400).json({ message: `${k} is required` });
    if (!/^\S+@\S+\.\S+$/.test(s(b.email)))
      return res.status(400).json({ message: "Email is not valid" });
    if (s(b.password).length < 8)
      return res
        .status(400)
        .json({ message: "Password must be at least 8 characters" });

    const user = await User.create({
      name: s(b.name),
      email: s(b.email).toLowerCase(),
      phone: s(b.phone),
      jobTitle: s(b.jobTitle),
      password: await bcrypt.hash(s(b.password), 10),
      role: "org_staff",
      organisation: req.user.organisation,
    });
    res.status(201).json({
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
    });
  } catch (err) {
    if (err.code === 11000)
      return res
        .status(409)
        .json({ message: "That email already has an account" });
    console.error(err);
    res.status(500).json({ message: "Something went wrong" });
  }
}

export async function removeStaff(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid id' })
  const r = await User.deleteOne({ _id: req.params.id, organisation: req.user.organisation, role: 'org_staff' })
  if (!r.deletedCount) return res.status(404).json({ message: 'Staff member not found' })
  res.json({ message: 'Removed' })
}

export async function unlockStaff(req, res) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid id' })

    // Only staff in the admin's own organisation can be unlocked from here
    const r = await User.updateOne(
      { _id: req.params.id, organisation: req.user.organisation, role: 'org_staff' },
      { failedLogins: 0, lockUntil: null }
    )
    if (!r.matchedCount) return res.status(404).json({ message: 'Staff member not found' })
    res.json({ message: 'Unlocked' })
  } catch (err) {
    console.error(err)
    res.status(500).json({ message: 'Something went wrong' })
  }
}
