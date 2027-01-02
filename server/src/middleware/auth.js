import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';

/**
 * Signs a JWT for a user id. Expires after 7 days.
 */
export function signToken(userId, secret = process.env.JWT_SECRET) {
  if (!secret) throw new Error('JWT_SECRET is not set.');
  return jwt.sign({ sub: userId }, secret, { algorithm: 'HS256', expiresIn: '7d' });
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
  let userId;
  try {
    userId = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] }).sub;
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Your session has expired. Please sign in again.', code: 'TOKEN_EXPIRED' });
    }
    return res.status(401).json({ error: 'Invalid or expired token', code: 'TOKEN_INVALID' });
  }
  try {
    const user = await User.findById(userId);
    if (!user) return res.status(401).json({ error: 'User no longer exists' });
    req.user = user;
    return next();
  } catch (err) {
    if (err.name === 'CastError') return res.status(401).json({ error: 'Invalid or expired token' });
    // A database problem is not a bad token: answering 401 would sign the user out.
    return next(err);
  }
}
