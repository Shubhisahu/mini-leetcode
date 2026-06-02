import { Router, Response } from 'express';
import { prisma } from '@leetcode/database';
import { requireAuth, AuthRequest } from '../middleware/auth';

const router = Router();

function contestStatus(c: { startsAt: Date; endsAt: Date }) {
  const now = new Date();
  if (c.startsAt > now) return 'UPCOMING';
  if (c.endsAt   > now) return 'ONGOING';
  return 'ENDED';
}

// GET /api/contests
router.get('/', async (_req, res: Response) => {
  try {
    const contests = await prisma.contest.findMany({
      where:   { isPublic: true },
      orderBy: { startsAt: 'desc' },
      include: {
        problems:     { select: { problemId: true } },
        participants: { select: { userId: true } },
      },
    });

    const now = new Date();
    return res.json(contests.map(c => ({
      id:               c.id,
      slug:             c.slug,
      title:            c.title,
      description:      c.description,
      style:            c.style,
      startsAt:         c.startsAt,
      endsAt:           c.endsAt,
      isRated:          c.isRated,
      status:           contestStatus(c),
      problemCount:     c.problems.length,
      participantCount: c.participants.length,
    })));
  } catch (e) {
    console.error('[Contests] list error:', e);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
});

// GET /api/contests/:slug
router.get('/:slug', async (req, res: Response) => {
  try {
    const { slug } = req.params;
    const contest = await prisma.contest.findUnique({
      where:   { slug },
      include: {
        problems: {
          include:  { problem: { select: { id: true, slug: true, title: true, difficulty: true } } },
          orderBy:  { orderIndex: 'asc' },
        },
        participants: {
          include:  { user: { select: { id: true, username: true } } },
          orderBy:  [{ totalScore: 'desc' }, { penaltyMinutes: 'asc' }],
          take: 50,
        },
      },
    });

    if (!contest) return res.status(404).json({ error: 'Contest not found' });

    return res.json({
      ...contest,
      status: contestStatus(contest),
    });
  } catch (e) {
    console.error('[Contests] detail error:', e);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
});

// POST /api/contests/:slug/register
router.post('/:slug/register', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { slug } = req.params;
    const userId   = req.user!.id;

    const contest = await prisma.contest.findUnique({ where: { slug } });
    if (!contest) return res.status(404).json({ error: 'Contest not found' });

    const now = new Date();
    if (contest.endsAt < now) {
      return res.status(400).json({ error: 'Contest has already ended' });
    }

    const existing = await prisma.contestParticipant.findUnique({
      where: { contestId_userId: { contestId: contest.id, userId } },
    });
    if (existing) return res.status(200).json({ message: 'Already registered', participant: existing });

    const participant = await prisma.contestParticipant.create({
      data: { contestId: contest.id, userId },
    });

    return res.status(201).json({ message: 'Registered successfully', participant });
  } catch (e) {
    console.error('[Contests] register error:', e);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
});

// GET /api/contests/:slug/my-status  (is current user registered?)
router.get('/:slug/my-status', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { slug } = req.params;
    const userId   = req.user!.id;

    const contest = await prisma.contest.findUnique({ where: { slug } });
    if (!contest) return res.status(404).json({ error: 'Contest not found' });

    const participant = await prisma.contestParticipant.findUnique({
      where: { contestId_userId: { contestId: contest.id, userId } },
    });

    return res.json({ registered: !!participant, participant });
  } catch (e) {
    return res.status(500).json({ error: 'Internal Server Error' });
  }
});

export default router;
