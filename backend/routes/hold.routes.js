import { Router } from "express";
import * as c from "../controllers/hold.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { requireApprovedOrg } from "../middleware/approvedPharmacy.middleware.js";

const router = Router();
router.use(requireAuth, requireRole("org_admin", "org_staff"));

const hospital = requireApprovedOrg("hospital");
const pharmacy = requireApprovedOrg("pharmacy");

router.get("/search", hospital, c.searchStock);
router.post("/", hospital, c.createHold);
router.get("/", requireApprovedOrg(), c.listHolds); // hospitals see theirs, pharmacies see incoming
router.post("/:id/cancel", hospital, c.cancelHold);
router.post("/:id/accept", pharmacy, c.acceptHold);
router.post("/:id/decline", pharmacy, c.declineHold);
router.post("/:id/collect", pharmacy, c.collectHold);

export default router;
