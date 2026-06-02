"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const problemController_1 = require("../controllers/problemController");
const router = (0, express_1.Router)();
// GET /api/problems
router.get('/', problemController_1.getProblems);
// GET /api/problems/:slug
router.get('/:slug', problemController_1.getProblemBySlug);
// GET /api/problems/:slug/starter/:lang
router.get('/:slug/starter/:lang', problemController_1.getStarterCode);
exports.default = router;
