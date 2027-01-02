const DATABASE_ERRORS = [
  'MongooseServerSelectionError',
  'MongoServerSelectionError',
  'MongoNetworkError',
  'MongoNetworkTimeoutError',
  'MongoNotConnectedError',
];

export const isDatabaseUnavailable = (err) =>
  DATABASE_ERRORS.includes(err?.name) || /buffering timed out/i.test(err?.message ?? '');

/** Central error handler. Never sends stack traces or internal messages to clients. */
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Request body is not valid JSON' });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large' });
  // Other problems with the request itself (bad encoding, aborted upload, ...).
  if (err?.type && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: 'Could not read the request' });
  }
  console.error(err);
  if (isDatabaseUnavailable(err)) {
    return res.status(503).json({ error: 'The database is temporarily unavailable. Please try again shortly.' });
  }
  return res.status(500).json({ error: 'Something went wrong' });
}
