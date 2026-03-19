import { Router } from 'express';
import { updateProfile } from '../../../controllers/auth/updateProfileController';
import { jwtTokenVerifier } from '../../../middlewares/auth/signIn/jwtTokenVerifierMiddleware';

const router = Router();

// PATCH /api/v1/auth/profile - update user profile
router.patch('/profile', jwtTokenVerifier, updateProfile);

export default router;
