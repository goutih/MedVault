import rateLimit from "express-rate-limit";

const make = (minutes, limit, message, extra = {}) =>
  rateLimit({
    windowMs: minutes * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message },
    ...extra,
  });

// Wrong passwords only: successful logins don't count against you
export const loginLimiter = make(
  15,
  Number(process.env.RATE_LIMIT_LOGIN_MAX) || 10,
  "Too many login attempts. Try again in 15 minutes.",
  { skipSuccessfulRequests: true },
);

export const registerLimiter = make(
  60,
  Number(process.env.RATE_LIMIT_REGISTER_MAX) || 5,
  "Too many registrations from this connection. Try again later.",
);

// Safety net for the whole API
export const apiLimiter = make(15, 300, "Too many requests. Slow down.");
