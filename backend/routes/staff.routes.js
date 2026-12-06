import { Router } from "express";
import {
  listStaff,
  addStaff,
  removeStaff,
} from "../controllers/staff.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";

const router = Router();
router.use(requireAuth, requireRole("org_admin")); // only the admin manages staff

router.get("/", listStaff);
router.post("/", addStaff);
router.delete("/:id", removeStaff);

export default router;
