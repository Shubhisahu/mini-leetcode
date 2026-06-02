import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-jwt-key-change-me-in-production';

export interface AuthRequest extends Request {
  user?: { id: string; username: string };
}

/**
 * Middleware: verify JWT from either:
 *   1. httpOnly cookie  (req.cookies.token)   ← preferred (browser)
 *   2. Authorization header  (Bearer <token>) ← fallback (API clients / Postman)
 */
export const requireAuth = (req: AuthRequest, res: Response, next: NextFunction) => {
  // 1. Try cookie first
  const cookieToken = req.cookies?.token as string | undefined;

  // 2. Fallback to Authorization header
  const authHeader = req.headers.authorization;
  const headerToken = authHeader?.startsWith('Bearer ')
    ? authHeader.split(' ')[1]
    : undefined;

  const token = cookieToken ?? headerToken;

  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: No token provided' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { id: string; username: string };
    req.user = decoded;
    return next();
  } catch {
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
  }
};
