import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';

process.env.JWT_SECRET ??= 'test-secret';
const USER_ID = 'a'.repeat(24);

async function me(token) {
  const server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return { status: res.status, body: await res.json() };
  } finally {
    await new Promise((r) => server.close(r));
  }
}

const sign = (options) => jwt.sign({ sub: USER_ID }, process.env.JWT_SECRET, options);

test('an expired token says the session expired', async () => {
  const { status, body } = await me(sign({ expiresIn: -10 }));
  assert.equal(status, 401);
  assert.equal(body.code, 'TOKEN_EXPIRED');
});

test('a forged or differently signed token is rejected', async () => {
  assert.equal((await me(jwt.sign({ sub: USER_ID }, 'another-secret'))).status, 401);
  assert.equal((await me(sign({ algorithm: 'HS512' }))).status, 401);
});

test('a database outage answers 503, so the app does not sign the user out', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(User, 'findById', async () => {
    throw Object.assign(new Error('no primary'), { name: 'MongooseServerSelectionError' });
  });
  assert.equal((await me(sign())).status, 503);
});
