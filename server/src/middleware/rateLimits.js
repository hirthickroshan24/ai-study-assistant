import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { intFromEnv } from '../lib/config.js';

const MINUTE = 60_000;

function limiter({ windowMs, limit, message, handler, ...rest }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: handler ?? ((req, res) => {
      const resetAt = req.rateLimit?.resetTime?.getTime() ?? Date.now() + windowMs;
      const minutes = Math.max(1, Math.ceil((resetAt - Date.now()) / MINUTE));
      res.status(429).json({
        error: `${message} Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
        code: 'RATE_LIMITED',
      });
    }),
    ...rest,
  });
}

const emailOf = (req) => (typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '');

// Only a wrong email or password counts as a failed sign-in.
const failedSignInsOnly = {
  skipSuccessfulRequests: true,
  requestWasSuccessful: (_req, res) => res.statusCode !== 401,
};

/** Builds fresh limiters. Counts are kept in memory, so a server restart clears them. */
export function createRateLimits() {
  const window = 15 * MINUTE;
  const signInMessage = 'Too many failed sign-in attempts.';
  return {
    api: limiter({
      windowMs: window,
      limit: intFromEnv('API_MAX_PER_15_MIN', 300),
      message: 'Too many requests.',
    }),
    login: [
      limiter({
        windowMs: window,
        limit: intFromEnv('LOGIN_MAX_FAILURES_PER_IP', 30),
        message: signInMessage,
        ...failedSignInsOnly,
      }),
      limiter({
        windowMs: window,
        limit: intFromEnv('LOGIN_MAX_FAILURES', 10),
        message: signInMessage,
        keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${emailOf(req)}`,
        ...failedSignInsOnly,
      }),
    ],
    // Per signed-in user. The app waits and carries on by itself when this is reached.
    ai: limiter({
      windowMs: MINUTE,
      limit: intFromEnv('AI_REQUESTS_PER_MINUTE', 10),
      keyGenerator: (req) => req.user.id,
      handler: (req, res) => {
        const resetAt = req.rateLimit?.resetTime?.getTime() ?? Date.now() + MINUTE;
        const seconds = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
        res.status(429).json({
          error: `Too many AI requests. Try again in ${seconds} seconds.`,
          code: 'RATE_LIMITED',
          retryable: true,
          retryAfter: seconds,
        });
      },
    }),
    register: limiter({
      windowMs: 60 * MINUTE,
      limit: intFromEnv('REGISTER_MAX_PER_HOUR', 10),
      message: 'Too many sign-up attempts from this network.',
    }),
  };
}
