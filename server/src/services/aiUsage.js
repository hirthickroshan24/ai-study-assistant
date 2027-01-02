/** Daily limits on Gemini calls, counted in MongoDB so they survive restarts. */
import { AsyncLocalStorage } from 'node:async_hooks';
import { AiUsage } from '../models/AiUsage.js';
import { intFromEnv } from '../lib/config.js';
import { dayKeyFormatter } from '../lib/dates.js';
import { GeminiServiceError, setBeforeGeminiCall } from './gemini.js';

export const RESET_TIME_ZONE = 'America/Los_Angeles'; // Gemini's own daily quota resets here.
export const DEFAULT_USER_DAILY = 30;
export const DEFAULT_GLOBAL_DAILY = 400;
const KEEP_MS = 2 * 24 * 60 * 60 * 1000;

const currentUser = new AsyncLocalStorage();
const dayKey = dayKeyFormatter(RESET_TIME_ZONE);
const clock = new Intl.DateTimeFormat('en-US', { timeZone: RESET_TIME_ZONE, hourCycle: 'h23', hour: 'numeric', minute: 'numeric' });

const timeOfDay = (date) => Object.fromEntries(clock.formatToParts(date).map((p) => [p.type, Number(p.value)]));

/** Milliseconds from now until the next midnight in the reset time zone. */
export function msUntilReset(now = new Date()) {
  const { hour, minute } = timeOfDay(now);
  let target = now.getTime() + ((24 - hour) * 60 - minute) * 60_000 - (now.getTime() % 60_000);
  // A daylight saving change during the day moves midnight by an hour.
  const landed = timeOfDay(new Date(target)).hour;
  if (landed === 23) target += 3_600_000;
  if (landed === 1) target -= 3_600_000;
  return target - now.getTime();
}

function limitError(scope, limit, now) {
  const minutes = Math.ceil(msUntilReset(now) / 60_000);
  const wait = `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  const reason =
    scope === 'user'
      ? `You've used all ${limit} AI requests for today.`
      : "The app has used all of today's AI requests.";
  return new GeminiServiceError(`${reason} The limit resets at midnight US Pacific time, in ${wait}. Finished parts are saved.`, {
    status: 429,
    code: 'AI_DAILY_LIMIT',
  });
}

/** Adds one to a counter unless it has reached the limit. The check and the add are one step. */
async function take(key, limit, now) {
  if (limit <= 0) return false;
  const filter = { _id: key, count: { $lt: limit } };
  const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(now.getTime() + KEEP_MS) } };
  try {
    await AiUsage.updateOne(filter, update, { upsert: true });
    return true;
  } catch (err) {
    if (err.code !== 11000) throw err;
    // The counter already exists: either it is full, or another request just created it.
    const result = await AiUsage.updateOne(filter, { $inc: { count: 1 } });
    return result.modifiedCount === 1;
  }
}

/** Reserves one Gemini call for a user, or throws when a daily limit is reached. */
export async function reserveAiCall(userId, now = new Date()) {
  const day = dayKey(now);
  const userLimit = intFromEnv('AI_DAILY_LIMIT_PER_USER', DEFAULT_USER_DAILY);
  const globalLimit = intFromEnv('AI_DAILY_LIMIT_GLOBAL', DEFAULT_GLOBAL_DAILY);
  const userKey = `user:${userId}:${day}`;
  if (!(await take(userKey, userLimit, now))) throw limitError('user', userLimit, now);
  if (!(await take(`global:${day}`, globalLimit, now))) {
    await AiUsage.updateOne({ _id: userKey }, { $inc: { count: -1 } }); // Nothing was sent.
    throw limitError('global', globalLimit, now);
  }
}

/** Runs a request so that every Gemini call it makes counts against this user. */
export const runAsAiUser = (userId, task) => currentUser.run(String(userId), task);

setBeforeGeminiCall(async () => {
  const userId = currentUser.getStore();
  if (userId) await reserveAiCall(userId);
});
