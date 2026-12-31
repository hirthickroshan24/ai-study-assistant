import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';

/**
 * Signs a JWT for a user id. Expires after 7 days.
 */
export function signToken(userId, secret = process.env.JWT_SECRET) {
  if (!secret) throw new Error('JWT_SECRET is not set.');
  return jwt.sign({ sub: userId }, secret, { expiresIn: '7d' });
}

/**
 * Express middleware: requires "Authorization: Bearer <token>" and attaches req.user.
 */
export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Missing or malformed Authorization header' });
  }
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.sub);
    if (!user) return res.status(401).json({ error: 'User no longer exists' });
    req.user = user;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}
