import { Router } from 'express'
import { getMe, updateMe, changePassword, updateOrganisation } from '../controllers/profile.controller.js'
import { requireAuth, requireRole } from '../middleware/auth.middleware.js'
import { loginLimiter } from '../middleware/rateLimit.js'

const router = Router()
router.use(requireAuth, requireRole('org_admin', 'org_staff'))

router.get('/me', getMe)
router.patch('/me', updateMe)
router.post('/password', loginLimiter, changePassword) // limiter stops password guessing
router.patch('/organisation', requireRole('org_admin'), updateOrganisation)

export default router