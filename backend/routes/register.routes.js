import { Router } from "express";
import {
  registerPharmacy,
  registerHospital,
} from "../controllers/register.controller.js";
import { handleUpload } from "../middleware/upload.js";

const router = Router();

import { registerLimiter } from "../middleware/rateLimit.js";
router.use(registerLimiter);
// Field names here must match the keys in CONFIG.files in the controller
router.post(
  "/pharmacy",
  handleUpload([
    { name: "premisesLicence", maxCount: 1 },
    { name: "pharmacistLicence", maxCount: 1 },
  ]),
  registerPharmacy,
);

router.post(
  "/hospital",
  handleUpload([
    { name: "facilityCertificate", maxCount: 1 },
    { name: "mdcnLicence", maxCount: 1 },
  ]),
  registerHospital,
);

export default router;
