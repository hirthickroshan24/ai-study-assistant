import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { checkEnv } from '../src/lib/env.js';
import { User } from '../src/models/User.js';

process.env.JWT_SECRET ??= 'test-secret';
afterEach(() => delete process.env.INVITE_CODE);

async function post(path, body) {
  const server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  } finally {
    await new Promise((r) => server.close(r));
  }
}

const account = { name: 'A', email: 'a@b.co', password: 'password123' };
const existing = (t) => t.mock.method(User, 'findOne', async () => ({}));

test('sign-up needs the right invite code and does not reveal existing emails without it', async (t) => {
  process.env.INVITE_CODE = 'open-sesame-123';
  const lookup = existing(t);
  for (const inviteCode of [undefined, '', 'wrong-code', ['open-sesame-123']]) {
    const res = await post('/api/auth/register', { ...account, inviteCode });
    assert.equal(res.status, 403);
    assert.equal(res.body.code, 'INVITE_INVALID');
  }
  assert.equal(lookup.mock.callCount(), 0);
  const ok = await post('/api/auth/register', { ...account, inviteCode: ' open-sesame-123 ' });
  assert.equal(ok.status, 409); // Past the invite check, on to the account lookup.
});

test('without a configured code, local sign-up works as before', async (t) => {
  existing(t);
  assert.equal((await post('/api/auth/register', account)).status, 409);
});

test('existing accounts sign in without any invite code', async (t) => {
  process.env.INVITE_CODE = 'open-sesame-123';
  t.mock.method(User, 'findOne', () => ({ select: async () => null }));
  assert.equal((await post('/api/auth/login', account)).status, 401);
});

test('production refuses to start without a long enough invite code', () => {
  const env = {
    NODE_ENV: 'production',
    MONGODB_URI: 'mongodb://h/db',
    JWT_SECRET: 'x'.repeat(40),
    GEMINI_API_KEY: 'k',
    CLIENT_ORIGIN: 'https://a.example',
  };
  assert.match(checkEnv(env).errors[0], /INVITE_CODE/);
  assert.match(checkEnv({ ...env, INVITE_CODE: 'short' }).errors[0], /INVITE_CODE/);
  assert.deepEqual(checkEnv({ ...env, INVITE_CODE: 'long-enough' }).errors, []);
});
