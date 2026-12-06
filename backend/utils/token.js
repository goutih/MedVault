import jwt from "jsonwebtoken";

const cookieOptions = {
  httpOnly: true,
  sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  secure: process.env.NODE_ENV === "production",
  maxAge: 8 * 60 * 60 * 1000,
};

export function setAuthCookie(res, user) {
  const token = jwt.sign(
    { id: user._id, role: user.role },
    process.env.JWT_SECRET,
    {
      expiresIn: "8h",
    },
  );
  res.cookie("token", token, cookieOptions);
}

export const clearAuthCookie = (res) => res.clearCookie("token", cookieOptions);

export const publicUser = (u) => ({
  id: u._id,
  name: u.name,
  email: u.email,
  role: u.role,
  organisation: u.organisation,
});
