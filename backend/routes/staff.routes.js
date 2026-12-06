import { Router } from 'express'
import { listStaff, addStaff, removeStaff, unlockStaff} from '../controllers/staff.controller.js'
import { requireAuth, requireRole } from '../middleware/auth.middleware.js'

const router = Router();
router.use(requireAuth, requireRole("org_admin")); // only the admin manages staff

router.get('/', listStaff)
router.post('/', addStaff)
router.delete('/:id', removeStaff)
router.post('/:id/unlock', unlockStaff)

export default router;
