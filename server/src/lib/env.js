/** Startup checks for environment variables. Messages name variables but never print values. */

// Settings that must be whole numbers when they are set.
export const NUMBER_SETTINGS = [
  'API_MAX_PER_15_MIN',
  'LOGIN_MAX_FAILURES',
  'LOGIN_MAX_FAILURES_PER_IP',
  'REGISTER_MAX_PER_HOUR',
  'TRUST_PROXY',
  'AI_DAILY_LIMIT_PER_USER',
  'AI_DAILY_LIMIT_GLOBAL',
  'AI_REQUESTS_PER_MINUTE',
  'MAX_DECKS_PER_USER',
  'MAX_NOTES_PER_DECK',
];

const MIN_SECRET_CHARS = 32;
const MIN_INVITE_CHARS = 8;
const has = (env, name) => typeof env[name] === 'string' && env[name].trim() !== '';

/**
 * Returns { errors, warnings }. Any error should stop the server.
 * Production is stricter than local development.
 */
export function checkEnv(env = process.env) {
  const errors = [];
  const warnings = [];
  const production = env.NODE_ENV === 'production';
  const strict = production ? errors : warnings;

  for (const name of ['MONGODB_URI', 'JWT_SECRET']) {
    if (!has(env, name)) errors.push(`${name} is not set.`);
  }
  if (has(env, 'MONGODB_URI') && !/^mongodb(\+srv)?:\/\//.test(env.MONGODB_URI.trim())) {
    errors.push('MONGODB_URI must start with mongodb:// or mongodb+srv://');
  }
  if (has(env, 'JWT_SECRET')) {
    if (env.JWT_SECRET === 'your_jwt_secret' || env.JWT_SECRET.length < MIN_SECRET_CHARS) {
      strict.push(`JWT_SECRET should be a random value of at least ${MIN_SECRET_CHARS} characters.`);
    }
  }
  if (!has(env, 'GEMINI_API_KEY')) strict.push('GEMINI_API_KEY is not set, so AI features will not work.');
  if (production && !has(env, 'CLIENT_ORIGIN')) errors.push('CLIENT_ORIGIN is not set (the frontend address).');
  if (production && (env.INVITE_CODE?.trim().length ?? 0) < MIN_INVITE_CHARS) {
    errors.push(`INVITE_CODE must be at least ${MIN_INVITE_CHARS} characters, so strangers cannot sign up.`);
  }
  for (const name of NUMBER_SETTINGS) {
    if (has(env, name) && !/^\d+$/.test(env[name].trim())) errors.push(`${name} must be a whole number.`);
  }
  return { errors, warnings };
}
