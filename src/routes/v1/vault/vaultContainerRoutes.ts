import { Router } from 'express';
import { listVaults, createVault, updateVault, deleteVault } from '../../../controllers/vault/vaultContainerController';
import { listFolders, createFolder, deleteFolder } from '../../../controllers/vault/foldersController';
import { listCategories, createCategory, deleteCategory } from '../../../controllers/vault/categoriesController';
import { jwtTokenVerifier } from '../../../middlewares/auth/signIn/jwtTokenVerifierMiddleware';

const router = Router();

// Vault containers
router.get('/', jwtTokenVerifier, listVaults);
router.post('/', jwtTokenVerifier, createVault);
router.patch('/:id', jwtTokenVerifier, updateVault);
router.delete('/:id', jwtTokenVerifier, deleteVault);

// Folders within a vault
router.get('/:vaultId/folders', jwtTokenVerifier, listFolders);
router.post('/:vaultId/folders', jwtTokenVerifier, createFolder);
router.delete('/:vaultId/folders/:id', jwtTokenVerifier, deleteFolder);

// Categories within a vault
router.get('/:vaultId/categories', jwtTokenVerifier, listCategories);
router.post('/:vaultId/categories', jwtTokenVerifier, createCategory);
router.delete('/:vaultId/categories/:id', jwtTokenVerifier, deleteCategory);

export default router;
