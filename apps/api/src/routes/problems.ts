import { Router } from 'express';
import { getProblems, getProblemBySlug, getStarterCode } from '../controllers/problemController';

const router = Router();

// GET /api/problems
router.get('/', getProblems);

// GET /api/problems/:slug
router.get('/:slug', getProblemBySlug);

// GET /api/problems/:slug/starter/:lang
router.get('/:slug/starter/:lang', getStarterCode);

export default router;
