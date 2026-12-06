import { Router } from "express";
import {
  getMyOrganisation,
  updateMyOrganisation,
} from "../controllers/organisation.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { handleUpload } from "../middleware/upload.js";

const router = Router();

router.use(requireAuth, requireRole("org_admin", "org_staff"));

router.get("/me", getMyOrganisation);

// Accepts every possible document field; the controller only uses the ones for this org's type
router.patch(
  "/me",
  handleUpload([
    { name: "premisesLicence", maxCount: 1 },
    { name: "pharmacistLicence", maxCount: 1 },
    { name: "facilityCertificate", maxCount: 1 },
    { name: "mdcnLicence", maxCount: 1 },
  ]),
  updateMyOrganisation,
);

export default router;
