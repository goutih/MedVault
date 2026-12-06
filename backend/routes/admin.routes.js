import { Router } from 'express'
import { listOrganisations, getOrganisation, viewDocument, reviewOrganisation, unlockUser } from '../controllers/admin.controller.js'
import { requireAuth, requireRole } from '../middleware/auth.middleware.js'

const router = Router();

// Everything in this file is for platform admins only
router.use(requireAuth, requireRole("platform_admin"));

router.get('/organisations', listOrganisations)
router.get('/organisations/:id', getOrganisation)
router.get('/organisations/:id/documents/:docId', viewDocument)
router.post('/organisations/:id/:action', reviewOrganisation)
router.post('/users/:id/unlock', unlockUser)

export default router;
