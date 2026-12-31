import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.js';
import deckRoutes from './routes/decks.js';
import aiRoutes from './routes/ai.js';
import quizRoutes from './routes/quizzes.js';
import flashcardRoutes from './routes/flashcards.js';
import statsRoutes from './routes/stats.js';
import activityRoutes from './routes/activity.js';

/**
 * Builds the Express app. Kept separate from listen() so tests can import it.
 */
export function createApp() {
  const app = express();

  app.use(cors({ origin: process.env.CLIENT_ORIGIN?.split(',') ?? 'http://localhost:5173' }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', authRoutes);
  app.use('/api/decks', deckRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/quizzes', quizRoutes);
  app.use('/api/flashcards', flashcardRoutes);
  app.use('/api/stats', statsRoutes);
  app.use('/api/activity', activityRoutes);

  app.use((_req, res) => res.status(404).json({ error: 'Not found' }));

  // Central error handler. Never leaks stack traces to clients.
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  });

  return app;
}
