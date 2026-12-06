import { Router } from "express";
import {
  listStock,
  addStock,
  updateStock,
  removeStock,
  confirmAll,
} from "../controllers/stock.controller.js";
import {
  template,
  previewCsv,
  importCsv,
} from "../controllers/stockCsv.controller.js";
import { handleCsvUpload } from "../middleware/upload.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { requireApprovedPharmacy } from "../middleware/approvedPharmacy.middleware.js";

const router = Router();

router.use(
  requireAuth,
  requireRole("org_admin", "org_staff"),
  requireApprovedPharmacy,
);

router.get("/", listStock);
router.post("/", addStock); // <- this is "add stock"

router.get("/template", template);
router.post("/import/preview", handleCsvUpload, previewCsv);
router.post("/import", handleCsvUpload, importCsv);
router.post("/confirm-all", confirmAll);

router.patch("/:id", updateStock);
router.delete("/:id", removeStock);

export default router;
