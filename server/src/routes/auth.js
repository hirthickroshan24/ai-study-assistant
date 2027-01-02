import { Router } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { requireAuth, signToken } from '../middleware/auth.js';

const router = Router();
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72; // bcrypt ignores anything after this.
const MAX_EMAIL_LENGTH = 254;

/** True when no invite code is configured, or the given one matches it. */
function inviteAccepted(given) {
  const expected = process.env.INVITE_CODE?.trim();
  if (!expected) return true; // Local development. Production refuses to start without one.
  const digest = (text) => createHash('sha256').update(text).digest();
  return typeof given === 'string' && timingSafeEqual(digest(given.trim()), digest(expected));
}

const areStrings = (...values) => values.every((value) => typeof value === 'string');
const duplicateEmail = (res) => res.status(409).json({ error: 'An account with this email already exists' });

// POST /api/auth/register  { name, email, password, inviteCode }
router.post('/register', async (req, res, next) => {
  try {
    const { name, email, password } = req.body ?? {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'name, email and password are required' });
    }
    if (!areStrings(name, email, password)) {
      return res.status(400).json({ error: 'name, email and password must be text' });
    }
    if (email.length > MAX_EMAIL_LENGTH) return res.status(400).json({ error: 'email is too long' });
    if (Buffer.byteLength(password) > MAX_PASSWORD_BYTES) {
      return res.status(400).json({ error: `Password must be at most ${MAX_PASSWORD_BYTES} characters` });
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      return res
        .status(400)
        .json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` });
    }
    // Checked before looking up the email, so outsiders can't tell which emails exist.
    if (!inviteAccepted(req.body.inviteCode)) {
      return res.status(403).json({ error: 'That invite code is not valid', code: 'INVITE_INVALID' });
    }
    const existing = await User.findOne({ email: email.toLowerCase().trim() });
    if (existing) return duplicateEmail(res);

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ name, email, passwordHash });
    return res.status(201).json({ token: signToken(user.id), user });
  } catch (err) {
    if (err.name === 'ValidationError') return res.status(400).json({ error: err.message });
    if (err.code === 11000) return duplicateEmail(res); // Two sign-ups at the same moment.
    return next(err);
  }
});

// POST /api/auth/login  { email, password }
router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body ?? {};
    if (!email || !password) return res.status(400).json({ error: 'email and password are required' });
    if (!areStrings(email, password) || email.length > MAX_EMAIL_LENGTH) {
      return res.status(400).json({ error: 'email or password is not valid' });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+passwordHash');
    // Same message for unknown email and wrong password, so accounts can't be enumerated.
    const valid = user && (await bcrypt.compare(password, user.passwordHash));
    if (!valid) return res.status(401).json({ error: 'Invalid email or password' });

    return res.json({ token: signToken(user.id), user });
  } catch (err) {
    return next(err);
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

export default router;
