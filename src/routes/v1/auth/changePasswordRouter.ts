import { Router } from 'express';
import { changePassword } from '../../../controllers/auth/changePasswordController';
import { jwtTokenVerifier } from '../../../middlewares/auth/signIn/jwtTokenVerifierMiddleware';

const router = Router();

// POST /api/v1/auth/change-password
router.post('/change-password', jwtTokenVerifier, changePassword);

export default router;
