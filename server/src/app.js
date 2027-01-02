import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';
import authRoutes from './routes/auth.js';
import deckRoutes from './routes/decks.js';
import aiRoutes from './routes/ai.js';
import quizRoutes from './routes/quizzes.js';
import flashcardRoutes from './routes/flashcards.js';
import statsRoutes from './routes/stats.js';
import activityRoutes from './routes/activity.js';
import { createRateLimits } from './middleware/rateLimits.js';
import { errorHandler } from './middleware/errors.js';
import { intFromEnv } from './lib/config.js';

const READY_TIMEOUT_MS = 3000;

async function pingMongo() {
  if (mongoose.connection.readyState !== 1) throw new Error('Not connected');
  await mongoose.connection.db.admin().command({ ping: 1 });
}

/** Rejects if the database does not answer in time. */
function withDeadline(promise) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Database ping timed out')), READY_TIMEOUT_MS);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

const allowedOrigins = () =>
  process.env.CLIENT_ORIGIN?.split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean) ?? 'http://localhost:5173';

/**
 * Builds the Express app. Kept separate from listen() so tests can import it.
 */
export function createApp({ pingDatabase = pingMongo } = {}) {
  const app = express();

  // Number of reverse proxies in front of the server. Needed to see real visitor IPs when hosted.
  app.set('trust proxy', intFromEnv('TRUST_PROXY', 0));
  const limits = createRateLimits();
  app.locals.aiRateLimit = limits.ai;

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: allowedOrigins() }));
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store'); // Responses hold private study data.
    next();
  });

  // Health checks come before the rate limit so monitoring is never blocked.
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/api/health/ready', async (req, res) => {
    // Temporary aid for choosing TRUST_PROXY after hosting. Leave PROXY_DEBUG unset otherwise.
    if (process.env.PROXY_DEBUG === 'true') {
      const hops = req.headers['x-forwarded-for']?.split(',').length ?? 0;
      console.log(`Proxy check: forwarded addresses=${hops}, TRUST_PROXY=${app.get('trust proxy')}, visitor=${req.ip}`);
    }
    try {
      await withDeadline(pingDatabase());
      return res.json({ status: 'ready' });
    } catch {
      return res.status(503).json({ status: 'unavailable' });
    }
  });

  app.use('/api', limits.api);
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/auth/login', limits.login);
  app.use('/api/auth/register', limits.register);
  app.use('/api/auth', authRoutes);
  app.use('/api/decks', deckRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/quizzes', quizRoutes);
  app.use('/api/flashcards', flashcardRoutes);
  app.use('/api/stats', statsRoutes);
  app.use('/api/activity', activityRoutes);

  app.use((_req, res) => res.status(404).json({ error: 'Not found' }));

  app.use(errorHandler);

  return app;
}
