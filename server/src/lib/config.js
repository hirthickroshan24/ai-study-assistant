/** Reads a whole number of zero or more from the environment, or returns the default. */
export function intFromEnv(name, fallback, env = process.env) {
  const raw = String(env[name] ?? '').trim();
  return /^\d+$/.test(raw) ? Number(raw) : fallback;
}
