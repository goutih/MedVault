import bcrypt from "bcryptjs";
import User from "../models/user.model.js";
import { setAuthCookie, clearAuthCookie, publicUser } from "../utils/token.js";

export async function login(req, res) {
  try {
    const { email, password } = req.body;
    if (typeof email !== "string" || typeof password !== "string") {
      return res
        .status(400)
        .json({ message: "Email and password are required" });
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() });

    if (user?.lockUntil && user.lockUntil > new Date()) {
      return res.status(429).json({
        message:
          "Account locked for 15 minutes after 5 failed attempts. Try again later.",
      });
    }

    const ok = user && (await bcrypt.compare(password, user.password));
    if (!ok) {
      if (user) {
        user.failedLogins += 1;
        if (user.failedLogins >= 5) {
          user.lockUntil = new Date(Date.now() + 15 * 60 * 1000);
          user.failedLogins = 0;
        }
        await user.save();
      }
      return res.status(401).json({
        message:
          "Incorrect email or password. After 5 failed attempts the account is locked for 15 minutes.",
      });
    }

    if (user.failedLogins || user.lockUntil) {
      user.failedLogins = 0;
      user.lockUntil = null;
      await user.save();
    }

    setAuthCookie(res, user);
    res.json(publicUser(user));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Something went wrong" });
  }
}

export function logout(req, res) {
  clearAuthCookie(res);
  res.json({ message: "Logged out" });
}

export function me(req, res) {
  res.json(publicUser(req.user));
}
