import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_TIMEOUT_MS,
  GeminiServiceError,
  generateJson,
  generateText,
  getGeminiConfig,
  mapGeminiError,
  parseJsonResponse,
  resetGeminiClientFactory,
  setGeminiClientFactory,
} from '../src/services/gemini.js';
import {
  assertNonEmptyNoteText,
  dedupeByKey,
  ensureNonEmptyString,
  ensurePlainObject,
  ensureStringArray,
  requestStructuredJson,
  truncateForPrompt,
} from '../src/services/aiService.js';

afterEach(() => {
  resetGeminiClientFactory();
});

test('getGeminiConfig uses defaults and respects env overrides', () => {
  const defaults = getGeminiConfig({});
  assert.equal(defaults.apiKey, '');
  assert.equal(defaults.model, DEFAULT_GEMINI_MODEL);
  assert.equal(defaults.timeoutMs, DEFAULT_TIMEOUT_MS);

  const custom = getGeminiConfig({
    GEMINI_API_KEY: '  fake-key-for-test  ',
    GEMINI_MODEL: '  gemini-custom-flash  ',
    GEMINI_TIMEOUT_MS: '15000',
  });
  assert.equal(custom.apiKey, 'fake-key-for-test');
  assert.equal(custom.model, 'gemini-custom-flash');
  assert.equal(custom.timeoutMs, 15000);
});

test('generateText fails cleanly with 503 when GEMINI_API_KEY is missing', async () => {
  await assert.rejects(
    () => generateText({ prompt: 'Hello', env: {} }),
    (err) => {
      assert.ok(err instanceof GeminiServiceError);
      assert.equal(err.status, 503);
      assert.equal(err.code, 'GEMINI_NOT_CONFIGURED');
      return true;
    }
  );
});

test('generateText rejects empty prompts before calling client', async () => {
  let called = false;
  const mockClient = {
    models: {
      generateContent: async () => {
        called = true;
        return { text: 'should not run' };
      },
    },
  };

  await assert.rejects(
    () => generateText({ prompt: '   ', client: mockClient }),
    (err) => err instanceof GeminiServiceError && err.status === 400
  );
  assert.equal(called, false);
});

test('generateText uses mocked client factory and returns text', async () => {
  let capturedRequest = null;
  setGeminiClientFactory(() => ({
    models: {
      generateContent: async (req) => {
        capturedRequest = req;
        return { text: 'Mocked response' };
      },
    },
  }));

  const text = await generateText({
    prompt: 'Summarize this',
    systemInstruction: 'Be concise',
    env: { GEMINI_API_KEY: 'fake-key', GEMINI_MODEL: 'gemini-test-model' },
  });

  assert.equal(text, 'Mocked response');
  assert.equal(capturedRequest.model, 'gemini-test-model');
  assert.equal(capturedRequest.contents, 'Summarize this');
  assert.equal(capturedRequest.config.systemInstruction, 'Be concise');
});

test('generateText maps timeouts to 504 GEMINI_TIMEOUT', async () => {
  const slowClient = {
    models: {
      generateContent: () => new Promise((resolve) => setTimeout(() => resolve({ text: 'late' }), 200)),
    },
  };

  await assert.rejects(
    () => generateText({ prompt: 'Slow', client: slowClient, timeoutMs: 25 }),
    (err) => {
      assert.ok(err instanceof GeminiServiceError);
      assert.equal(err.status, 504);
      assert.equal(err.code, 'GEMINI_TIMEOUT');
      return true;
    }
  );
});

test('mapGeminiError maps rate limit, auth, and upstream errors safely', () => {
  const rateLimit = mapGeminiError({ status: 429, message: 'RESOURCE_EXHAUSTED' });
  assert.equal(rateLimit.status, 429);
  assert.equal(rateLimit.code, 'GEMINI_RATE_LIMIT');

  const auth = mapGeminiError({ status: 403, message: 'API_KEY_INVALID secret-xyz' });
  assert.equal(auth.status, 502);
  assert.equal(auth.code, 'GEMINI_AUTH_ERROR');
  assert.equal(auth.message.includes('secret-xyz'), false);

  const notFound = mapGeminiError({ status: 404, message: 'models/old-model NOT_FOUND' });
  assert.equal(notFound.status, 502);
  assert.equal(notFound.code, 'GEMINI_MODEL_NOT_FOUND');
  assert.equal(notFound.message.includes('old-model'), false);

  const busy = mapGeminiError({ status: 503, message: 'UNAVAILABLE high demand' });
  assert.equal(busy.status, 503);
  assert.equal(busy.code, 'GEMINI_SERVICE_UNAVAILABLE');
  assert.equal(busy.message, 'AI service is temporarily busy. Please try again.');

  const upstream = mapGeminiError(new Error('internal stack secret-abc'));
  assert.equal(upstream.status, 502);
  assert.equal(upstream.code, 'GEMINI_UPSTREAM_ERROR');
  assert.equal(upstream.message.includes('secret-abc'), false);
});

test('parseJsonResponse parses plain JSON and fenced JSON, rejects invalid JSON', () => {
  assert.deepEqual(parseJsonResponse('{"ok":true}'), { ok: true });
  assert.deepEqual(parseJsonResponse('```json\n{"ok":true}\n```'), { ok: true });

  assert.throws(
    () => parseJsonResponse('not json at all'),
    (err) => err instanceof GeminiServiceError && err.code === 'GEMINI_INVALID_RESPONSE'
  );
  assert.throws(
    () => parseJsonResponse('   '),
    (err) => err instanceof GeminiServiceError && err.code === 'GEMINI_INVALID_RESPONSE'
  );
});

test('generateJson requests application/json and parses output', async () => {
  let mimeType = null;
  const mockClient = {
    models: {
      generateContent: async (req) => {
        mimeType = req.config.responseMimeType;
        return { text: '{"overview":"Test"}' };
      },
    },
  };

  const result = await generateJson({ prompt: 'Return JSON', client: mockClient });
  assert.equal(mimeType, 'application/json');
  assert.deepEqual(result, { overview: 'Test' });
});

test('aiService helpers validate note input, arrays, objects, and deduplicate items', () => {
  assert.equal(assertNonEmptyNoteText('  hello  '), 'hello');
  assert.throws(() => assertNonEmptyNoteText('   '), (err) => err.status === 400);
  assert.equal(truncateForPrompt('abcdef', 4), 'abcd');

  assert.deepEqual(ensurePlainObject({ a: 1 }), { a: 1 });
  assert.throws(() => ensurePlainObject(['nope']), (err) => err.code === 'GEMINI_INVALID_RESPONSE');
  assert.equal(ensureNonEmptyString('  hi  ', 'field'), 'hi');
  assert.throws(() => ensureNonEmptyString('   ', 'field'), (err) => err.code === 'GEMINI_INVALID_RESPONSE');

  assert.deepEqual(ensureStringArray([' a ', '', 'b'], 'items', { minItems: 2 }), ['a', 'b']);
  assert.throws(() => ensureStringArray(['only one'], 'items', { minItems: 2 }), (err) => err.status === 502);

  const deduped = dedupeByKey(
    [{ q: 'What is ATP?' }, { q: 'what  is atp?' }, { q: 'What is DNA?' }],
    (x) => x.q
  );
  assert.equal(deduped.length, 2);
});

test('requestStructuredJson runs validator and wraps unexpected errors safely', async () => {
  const valid = await requestStructuredJson({
    prompt: 'Test',
    generator: async () => ({ title: '  OK  ' }),
    validate: (raw) => ({ title: ensureNonEmptyString(raw.title, 'title') }),
  });
  assert.deepEqual(valid, { title: 'OK' });

  await assert.rejects(
    () =>
      requestStructuredJson({
        prompt: 'Test',
        generator: async () => ({}),
        validate: () => {
          throw new Error('boom internal');
        },
      }),
    (err) => err instanceof GeminiServiceError && err.code === 'GEMINI_INVALID_RESPONSE'
  );
});
