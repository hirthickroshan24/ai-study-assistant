import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

// These tests cover the auth guard only, so they never reach the database.
process.env.JWT_SECRET ??= 'test-secret';

let server;
let base;

before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((r) => server.close(r)));

test('listing decks requires a token', async () => {
  const res = await fetch(`${base}/api/decks`);
  assert.equal(res.status, 401);
});

test('creating a deck requires a token', async () => {
  const res = await fetch(`${base}/api/decks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Biology' }),
  });
  assert.equal(res.status, 401);
});

test('adding a note requires a token, even for a file upload', async () => {
  const form = new FormData();
  form.append('file', new Blob(['hello'], { type: 'text/plain' }), 'a.txt');
  const res = await fetch(`${base}/api/decks/64b000000000000000000000/notes`, {
    method: 'POST',
    body: form,
  });
  assert.equal(res.status, 401);
});

test('deleting a note requires a token', async () => {
  const res = await fetch(
    `${base}/api/decks/64b000000000000000000000/notes/64b000000000000000000001`,
    { method: 'DELETE' }
  );
  assert.equal(res.status, 401);
});
