"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getStarterCode = exports.getProblemBySlug = exports.getProblems = void 0;
const database_1 = require("@leetcode/database");
const getProblems = async (req, res) => {
    try {
        const problems = await database_1.prisma.problem.findMany({
            select: {
                id: true,
                slug: true,
                title: true,
                difficulty: true,
                xpReward: true,
            },
            where: {
                isPublished: true, // Only fetch published problems
            },
        });
        res.status(200).json(problems);
    }
    catch (error) {
        console.error('Error fetching problems:', error);
        res.status(500).json({ error: 'Failed to fetch problems' });
    }
};
exports.getProblems = getProblems;
const getProblemBySlug = async (req, res) => {
    try {
        const { slug } = req.params;
        const problem = await database_1.prisma.problem.findUnique({
            where: {
                slug: slug,
            },
            include: {
                tags: {
                    include: {
                        tag: true,
                    },
                },
            },
        });
        if (!problem) {
            return res.status(404).json({ error: 'Problem not found' });
        }
        res.status(200).json(problem);
    }
    catch (error) {
        console.error(`Error fetching problem ${req.params.slug}:`, error);
        res.status(500).json({ error: 'Failed to fetch problem' });
    }
};
exports.getProblemBySlug = getProblemBySlug;
const getStarterCode = async (req, res) => {
    try {
        const { slug, lang } = req.params;
        const problem = await database_1.prisma.problem.findUnique({ where: { slug } });
        if (!problem)
            return res.status(404).json({ error: 'Problem not found' });
        const language = await database_1.prisma.languageConfig.findUnique({ where: { identifier: lang } });
        if (!language)
            return res.status(404).json({ error: 'Language not supported' });
        const starterCode = await database_1.prisma.starterCode.findUnique({
            where: {
                problemId_languageId: {
                    problemId: problem.id,
                    languageId: language.id,
                }
            }
        });
        if (!starterCode) {
            return res.status(404).json({ error: 'Starter code not found for this language' });
        }
        res.status(200).json({ code: starterCode.userTemplate });
    }
    catch (error) {
        console.error(`Error fetching starter code:`, error);
        res.status(500).json({ error: 'Failed to fetch starter code' });
    }
};
exports.getStarterCode = getStarterCode;
