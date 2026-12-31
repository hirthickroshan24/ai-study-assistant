const DAY_MS = 24 * 60 * 60 * 1000;

/** Returns a valid IANA time zone name, falling back to UTC. */
export function safeTimeZone(value) {
  if (typeof value !== 'string' || !value || value.length > 64) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return value;
  } catch {
    return 'UTC';
  }
}

/** Returns a function that turns a Date into "YYYY-MM-DD" in the given time zone. */
export function dayKeyFormatter(timeZone) {
  // The en-CA locale formats dates as YYYY-MM-DD.
  const format = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  return (date) => format.format(date);
}

/** Moves a "YYYY-MM-DD" key by a number of days. */
export function shiftDay(key, days) {
  return new Date(Date.parse(`${key}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Streaks from the set of days with study activity.
 * The current streak survives until the end of the day after the last active day.
 */
export function computeStreaks(activeDays, today) {
  const days = [...new Set(activeDays)].sort();
  let longest = 0;
  let run = 0;
  for (let i = 0; i < days.length; i++) {
    run = i > 0 && shiftDay(days[i - 1], 1) === days[i] ? run + 1 : 1;
    longest = Math.max(longest, run);
  }

  const set = new Set(days);
  const studiedToday = set.has(today);
  let cursor = studiedToday ? today : shiftDay(today, -1);
  let current = 0;
  while (set.has(cursor)) {
    current += 1;
    cursor = shiftDay(cursor, -1);
  }
  return { current, longest, studiedToday };
}
