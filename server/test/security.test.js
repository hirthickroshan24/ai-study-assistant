import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { checkEnv } from '../src/lib/env.js';
import { errorHandler } from '../src/middleware/errors.js';
import { User } from '../src/models/User.js';

process.env.JWT_SECRET ??= 'test-secret';

/** Runs a test against a fresh app, so rate limit counters start at zero. */
async function withApp(run, options) {
  const server = createApp(options).listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body) =>
    fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  try {
    await run({ base, post });
  } finally {
    await new Promise((r) => server.close(r));
  }
}

/** findOne(...).select(...) that finds no account, so every sign-in fails. */
function noSuchUser(t) {
  t.mock.method(User, 'findOne', () => ({ select: async () => null }));
}

test('responses carry security headers and are not cached', () =>
  withApp(async ({ base }) => {
    const res = await fetch(`${base}/api/health`);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(res.headers.get('strict-transport-security'));
    assert.ok(res.headers.get('content-security-policy'));
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('cache-control'), 'no-store');
  }));

test('readiness follows the database', async () => {
  await withApp(async ({ base }) => {
    const res = await fetch(`${base}/api/health/ready`);
    assert.equal(res.status, 200);
  }, { pingDatabase: async () => {} });
  await withApp(async ({ base }) => {
    const res = await fetch(`${base}/api/health/ready`);
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { status: 'unavailable' });
    assert.equal((await fetch(`${base}/api/health`)).status, 200);
  });
});

test('bad JSON and oversized bodies get clear errors', () =>
  withApp(async ({ post }) => {
    const bad = await post('/api/auth/login', '{oops');
    assert.equal(bad.status, 400);
    assert.match((await bad.json()).error, /valid JSON/);
    const huge = await post('/api/auth/login', { email: 'a'.repeat(1_100_000) });
    assert.equal(huge.status, 413);
  }));

test('non-text login and registration fields are rejected, not crashed on', () =>
  withApp(async ({ post }) => {
    assert.equal((await post('/api/auth/login', { email: { $ne: null }, password: 'x' })).status, 400);
    assert.equal((await post('/api/auth/register', { name: 'A', email: 5, password: 'longenough' })).status, 400);
    const long = await post('/api/auth/register', { name: 'A', email: 'a@b.co', password: 'x'.repeat(73) });
    assert.equal(long.status, 400);
  }));

test('the 11th wrong sign-in for one email is blocked, other emails still work', (t) =>
  withApp(async ({ post }) => {
    noSuchUser(t);
    for (let i = 0; i < 10; i += 1) {
      assert.equal((await post('/api/auth/login', { email: 'a@b.co', password: 'wrong' })).status, 401);
    }
    const blocked = await post('/api/auth/login', { email: ' A@B.co ', password: 'wrong' });
    assert.equal(blocked.status, 429);
    assert.match((await blocked.json()).error, /Try again in \d+ minutes?\./);
    assert.ok(blocked.headers.get('retry-after'));
    assert.equal((await post('/api/auth/login', { email: 'c@d.co', password: 'wrong' })).status, 401);
  }));

test('30 wrong sign-ins from one address block that address', (t) =>
  withApp(async ({ post }) => {
    noSuchUser(t);
    for (let i = 0; i < 30; i += 1) {
      assert.equal((await post('/api/auth/login', { email: `u${i}@b.co`, password: 'wrong' })).status, 401);
    }
    assert.equal((await post('/api/auth/login', { email: 'new@b.co', password: 'wrong' })).status, 429);
  }));

test('the 11th sign-up attempt in an hour is blocked', () =>
  withApp(async ({ post }) => {
    for (let i = 0; i < 10; i += 1) assert.equal((await post('/api/auth/register', {})).status, 400);
    assert.equal((await post('/api/auth/register', {})).status, 429);
  }));

test('general requests are limited but health checks are not', () =>
  withApp(async ({ base }) => {
    for (let i = 0; i < 300; i += 1) await (await fetch(`${base}/api/nope`)).arrayBuffer();
    assert.equal((await fetch(`${base}/api/nope`)).status, 429);
    assert.equal((await fetch(`${base}/api/health`)).status, 200);
  }));

test('a database outage is reported as 503 without internal details', (t) => {
  t.mock.method(console, 'error', () => {});
  const err = Object.assign(new Error('connect ECONNREFUSED 10.0.0.1'), { name: 'MongoNetworkError' });
  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  errorHandler(err, {}, res, () => {});
  assert.equal(res.code, 503);
  assert.doesNotMatch(res.body.error, /10\.0/);
});

test('startup checks: local is lenient, production is strict, values are never printed', () => {
  const local = { MONGODB_URI: 'mongodb://localhost/x', JWT_SECRET: 'short-secret' };
  const dev = checkEnv(local);
  assert.deepEqual(dev.errors, []);
  assert.equal(dev.warnings.length, 2);
  const prod = checkEnv({ ...local, INVITE_CODE: 'long-enough-code', NODE_ENV: 'production' });
  assert.equal(prod.errors.length, 3);
  assert.doesNotMatch([...prod.errors, ...dev.warnings].join(' '), /short-secret|localhost/);
  assert.equal(checkEnv({}).errors.length, 2);
  assert.match(checkEnv({ ...local, API_MAX_PER_15_MIN: 'lots' }).errors[0], /whole number/);
});
