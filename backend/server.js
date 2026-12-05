import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";
import authRoutes from "./routes/auth.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import registerRoutes from "./routes/register.routes.js";
import organisationRoutes from "./routes/organisation.routes.js";
import { apiLimiter } from "./middleware/rateLimit.js";
import holdRoutes from "./routes/hold.routes.js";
import staffRoutes from "./routes/staff.routes.js";
import stockRoutes from "./routes/stock.routes.js";
import cors from "cors";



const allowed = [
  "http://127.0.0.1:5501",
  "http://localhost:5501",
  process.env.FRONTEND_URL,
].filter(Boolean);

app.use(
  cors({
    origin: (origin, cb) => cb(null, !origin || allowed.includes(origin)),
    credentials: true,
  }),
);

const app = express();
app.set("trust proxy", 1);
app.use(express.json());
app.use(cookieParser());

app.get("/api/health", (req, res) => res.json({ ok: true }));
app.use("/api", apiLimiter);
app.use("/api/auth", authRoutes);
app.use("/api/register", registerRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/organisation", organisationRoutes);
app.use("/api/holds", holdRoutes);
app.use("/api/staff", staffRoutes);
app.use("/api/stock", stockRoutes);

// Catch-all so errors always come back as JSON
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ message: "Something went wrong" });
});

await mongoose.connect(process.env.MONGO_URI);
console.log("MongoDB connected");

app.listen(process.env.PORT, () => {
  console.log(`Server on http://localhost:${process.env.PORT}`);
});
