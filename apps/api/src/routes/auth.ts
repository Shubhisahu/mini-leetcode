import { Router, Request, Response } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { prisma } from '@leetcode/database';
import { requireAuth, AuthRequest } from '../middleware/auth';

const router     = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-jwt-key-change-me-in-production';

/** Shared cookie options — httpOnly so JS can never read the token */
const COOKIE_OPTIONS = {
  httpOnly: true,
  secure:   false,        // set to true in production (HTTPS only)
  sameSite: 'lax' as const,
  maxAge:   7 * 24 * 60 * 60 * 1000, // 7 days in ms
  path:     '/',
};

// ── POST /api/auth/register ─────────────────────────────────────────────────
router.post('/register', async (req: Request, res: Response) => {
  try {
    const { username, email, password } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const existingUser = await prisma.user.findFirst({
      where: { OR: [{ email }, { username }] },
    });
    if (existingUser) {
      return res.status(400).json({ error: 'Username or Email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const newUser = await prisma.user.create({
      data: { username, email, passwordHash },
    });

    const token = jwt.sign(
      { id: newUser.id, username: newUser.username },
      JWT_SECRET,
      { expiresIn: '7d' },
    );

    // Set httpOnly cookie — the browser stores and sends this automatically
    res.cookie('token', token, COOKIE_OPTIONS);

    return res.status(201).json({
      message: 'Registration successful',
      user: { id: newUser.id, username: newUser.username, email: newUser.email },
    });
  } catch (error) {
    console.error('[Auth] Register Error:', error);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
});

// ── POST /api/auth/login ────────────────────────────────────────────────────
router.post('/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.passwordHash) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const passwordMatch = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatch) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { id: user.id, username: user.username },
      JWT_SECRET,
      { expiresIn: '7d' },
    );

    // Set httpOnly cookie
    res.cookie('token', token, COOKIE_OPTIONS);

    return res.status(200).json({
      message: 'Login successful',
      user: { id: user.id, username: user.username, email: user.email },
    });
  } catch (error) {
    console.error('[Auth] Login Error:', error);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
});

// ── POST /api/auth/logout ───────────────────────────────────────────────────
router.post('/logout', (_req: Request, res: Response) => {
  res.clearCookie('token', { path: '/' });
  return res.status(200).json({ message: 'Logged out successfully' });
});

// ── GET /api/auth/profile ───────────────────────────────────────────────────
router.get('/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const user = await prisma.user.findUnique({
      where:  { id: userId },
      select: {
        id: true, username: true, email: true,
        xp: true, rating: true, problemsSolved: true, createdAt: true,
      },
    });

    if (!user) return res.status(404).json({ error: 'User not found' });
    return res.status(200).json(user);
  } catch (error) {
    console.error('[Auth] Profile Error:', error);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
});

// ── GET /api/auth/me ────────────────────────────────────────────────────────
// Lightweight "am I logged in?" endpoint — used by Navbar on mount
router.get('/me', requireAuth, (req: AuthRequest, res: Response) => {
  return res.status(200).json({ user: req.user });
});

export default router;
