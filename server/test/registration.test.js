import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { checkEnv } from '../src/lib/env.js';
import { User } from '../src/models/User.js';

process.env.JWT_SECRET ??= 'test-secret';

test('anyone can sign up with a name, email and password', async (t) => {
  t.mock.method(User, 'findOne', async () => null);
  const create = t.mock.method(User, 'create', async ({ name, email }) => ({ id: 'a'.repeat(24), name, email }));
  const server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'A', email: 'a@b.co', password: 'password123' }),
    });
    assert.equal(res.status, 201);
    assert.ok((await res.json()).token);
    const saved = create.mock.calls[0].arguments[0];
    assert.notEqual(saved.passwordHash, 'password123'); // Only the hash is stored.
    assert.equal(saved.password, undefined);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('production starts without any invite code setting', () => {
  const env = {
    NODE_ENV: 'production',
    MONGODB_URI: 'mongodb://h/db',
    JWT_SECRET: 'x'.repeat(40),
    GEMINI_API_KEY: 'k',
    CLIENT_ORIGIN: 'https://a.example',
  };
  assert.deepEqual(checkEnv(env).errors, []);
});
