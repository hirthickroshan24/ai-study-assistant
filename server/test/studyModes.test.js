import { test, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { signToken } from '../src/middleware/auth.js';
import { CHUNK_CHARS, chunkText, missingReferences } from '../src/lib/chunking.js';
import { mergeExam } from '../src/services/studyService.js';
import { User } from '../src/models/User.js';
import { Deck } from '../src/models/Deck.js';
import { Note } from '../src/models/Note.js';
import { StudyMaterial } from '../src/models/StudyMaterial.js';
import { StudyActivity } from '../src/models/StudyActivity.js';
import { resetGeminiClientFactory, setGeminiClientFactory } from '../src/services/gemini.js';
import { AiUsage } from '../src/models/AiUsage.js';

// Usage limits have their own tests in usageLimits.test.js.
AiUsage.updateOne = async () => ({ modifiedCount: 1 });
process.env.AI_REQUESTS_PER_MINUTE = '1000';

process.env.JWT_SECRET ??= 'test-secret';
process.env.GEMINI_API_KEY ??= 'test-gemini-key';

const owner = new mongoose.Types.ObjectId();
const stranger = new mongoose.Types.ObjectId();
const deckId = new mongoose.Types.ObjectId();
const auth = (id = owner) => ({ Authorization: `Bearer ${signToken(id.toString())}` });

// A long slide deck: about 43,000 characters, well past the old 30,000 limit.
const slides = (count = 43) =>
  Array.from({ length: count }, (_, i) => `Slide ${i + 1}\nTOPIC-${i + 1}: ${'solidity detail '.repeat(60)}`).join('\n\n');

const originals = [
  [User, 'findById'],
  [Deck, 'exists'],
  [Note, 'findOne'],
  [StudyMaterial, 'find'],
  [StudyMaterial, 'findOne'],
  [StudyActivity, 'create'],
].map(([model, name]) => [model, name, model[name]]);

let server;
let base;
let note;
let stored; // mode -> plain object, standing in for the database
let prompts;

before(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  stored = new Map();
  prompts = [];
  useNote(slides());
  User.findById = async (id) => ({ _id: new mongoose.Types.ObjectId(String(id)), id: String(id) });
  Deck.exists = async (f) => String(f.owner) === String(owner);
  Note.findOne = async (f) => (String(f.owner) === String(owner) && String(f._id) === note.id ? note : null);
  StudyMaterial.find = async () => [...stored.values()].map((data) => new StudyMaterial(data));
  StudyMaterial.findOne = async ({ mode }) => (stored.has(mode) ? new StudyMaterial(stored.get(mode)) : null);
  StudyMaterial.prototype.save = async function save() {
    await this.validate();
    stored.set(this.mode, this.toObject());
    return this;
  };
  StudyActivity.create = async () => {};
  useGemini(answer);
});

afterEach(() => {
  resetGeminiClientFactory();
  delete StudyMaterial.prototype.save;
  originals.forEach(([model, name, fn]) => {
    model[name] = fn;
  });
});

function useNote(content, extra = {}) {
  note = new Note({ owner, deck: deckId, title: 'Solidity', content, ...extra });
  note.save = async () => note;
}

const summaryJson = (topics) =>
  JSON.stringify({
    overview: 'Overview of Solidity.',
    mainConcepts: ['Smart contracts'],
    importantTopics: topics,
    importantPoints: ['Point'],
    keyDefinitions: [{ term: 'Contract', definition: 'Code on a chain.' }],
    importantFacts: ['Fact'],
  });

/** A stand-in for Gemini that only "knows" what is in the prompt it receives. */
function answer(prompt) {
  const topics = [...new Set(prompt.match(/TOPIC-\d+/g) ?? [])];
  if (prompt.includes('"overview"')) return summaryJson(topics);
  const numbers = [...prompt.matchAll(/^Slide (\d+)/gm)].map((m) => m[1]);
  if (prompt.startsWith('Create exam preparation')) {
    return `## Important definitions\n- **Contract:** code\n\n## Short-answer questions\n**Q:** About ${topics[0]}?\n\n**Answer:** ${topics.join(' ')}`;
  }
  return numbers.map((n) => `## TOPIC-${n} (Slide ${n})\nExplained.`).join('\n\n');
}

function useGemini(reply) {
  setGeminiClientFactory(() => ({
    models: {
      generateContent: async ({ contents }) => {
        prompts.push(contents);
        const out = reply(contents);
        return typeof out === 'string' ? { text: out } : out;
      },
    },
  }));
}

const url = (path = '') => `${base}/api/ai/notes/${note.id}/materials${path}`;
const step = (mode, body = {}, headers = auth()) =>
  fetch(url(`/${mode}`), {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
const list = async () => (await (await fetch(url(), { headers: auth() })).json()).materials;

async function generate(mode, body) {
  let result = await (await step(mode, body)).json();
  while (result.done === false) result = await (await step(mode)).json();
  assert.equal(result.done, true, JSON.stringify(result));
  return result;
}

test('chunking keeps every line, in order, within the size limit', () => {
  const text = `${slides()}\n\n# Code\n\`\`\`solidity\n# not a heading\nuint x;\n\`\`\`\n\n${'long '.repeat(5000)}`;
  const chunks = chunkText(text);
  assert.ok(chunks.length > 4);
  assert.ok(chunks.every((c) => c.text.length <= CHUNK_CHARS));
  const words = (s) => s.replace(/^Slide \d+ \(continued\)$/gm, '').split(/\s+/).filter(Boolean);
  assert.deepEqual(words(chunks.map((c) => c.text).join('\n')), words(text));
  assert.match(chunks[0].label, /^Slides 1–/);
  const numbers = chunks.flatMap((c) => c.references.map((r) => r.number));
  assert.deepEqual([...new Set(numbers)], Array.from({ length: 43 }, (_, i) => i + 1));
});

test('missing slide and page references are detected', () => {
  const refs = [1, 2, 3, 4, 5].map((number) => ({ kind: 'Slide', number }));
  assert.deepEqual(missingReferences('Slides 1, 2 and 3. Slide 5.', refs), ['Slide 4']);
  assert.deepEqual(missingReferences('(Slides 1-5)', refs), []);
});

test('exam parts are merged by heading without losing content or repeating list items', () => {
  const merged = mergeExam([
    '## Important definitions\n- **A:** a\n\n## Revision checklist\n- [ ] one',
    '## Important definitions\n- **A:** a\n- **B:** b\n\n## Extra topic\nKept.',
  ]);
  assert.equal(merged.match(/\*\*A:\*\*/g).length, 1);
  assert.match(merged, /\*\*B:\*\*/);
  assert.match(merged, /### Extra topic\n\nKept\./);
  assert.ok(merged.indexOf('Important definitions') < merged.indexOf('Revision checklist'));
});

test('detailed notes cover the whole long document in order, one request per part', async () => {
  const total = chunkText(note.content).length;
  const first = await (await step('detailed')).json();
  assert.deepEqual(first, { done: false, progress: { completed: 1, total } });
  assert.equal(prompts.length, 1);
  assert.deepEqual((await list()).detailed.progress, { completed: 1, total });

  let result = first;
  while (!result.done) result = await (await step('detailed')).json();
  const { content, missing } = result.material;
  assert.equal(prompts.length, total);
  assert.deepEqual(missing, []);
  assert.deepEqual(
    [...content.matchAll(/^## TOPIC-(\d+)/gm)].map((m) => Number(m[1])),
    Array.from({ length: 43 }, (_, i) => i + 1)
  );
  assert.match(prompts.at(-1), /Already explained in earlier parts/);
});

test('quick overview reads every part, then merges them', async () => {
  const total = chunkText(note.content).length + 1;
  const result = await generate('quick');
  assert.equal(prompts.length, total);
  assert.match(prompts.at(-1), /Merge them/);
  assert.ok(result.material.summary.importantTopics.includes('TOPIC-43'));
  assert.ok(result.note.aiSummary.importantTopics.includes('TOPIC-1'));
});

test('exam preparation includes later sections', async () => {
  const { material } = await generate('exam');
  assert.match(material.content, /## Important definitions/);
  assert.match(material.content, /## Short-answer questions/);
  assert.match(material.content, /TOPIC-43/);
});

test('each mode is saved and regenerated without touching the others', async () => {
  await generate('quick');
  await generate('detailed');
  await generate('exam');
  const before = await list();

  useGemini((prompt) => answer(prompt).replaceAll('Explained.', 'Explained again.'));
  await generate('detailed', { restart: true });
  const now = await list();
  assert.match(now.detailed.content, /Explained again/);
  assert.equal(now.exam.content, before.exam.content);
  assert.deepEqual(now.quick.summary, before.quick.summary);
});

test('a rate limit keeps finished parts and can be resumed', async () => {
  await step('detailed');
  useGemini(() => {
    throw Object.assign(new Error('RESOURCE_EXHAUSTED'), { status: 429 });
  });
  const res = await step('detailed');
  assert.equal(res.status, 429);
  const body = await res.json();
  assert.equal(body.retryable, true);
  assert.equal(body.retryAfter, 30);
  assert.doesNotMatch(JSON.stringify(body), /test-gemini-key/);
  assert.equal((await list()).detailed.progress.completed, 1);

  useGemini(answer);
  assert.match((await generate('detailed')).material.content, /TOPIC-43/);
});

test('a failed regeneration keeps the previous result', async () => {
  await generate('detailed');
  const saved = (await list()).detailed.content;
  useGemini(() => {
    throw new Error('API_KEY_INVALID');
  });
  const res = await step('detailed', { restart: true });
  assert.equal(res.status, 502);
  assert.equal((await res.json()).retryable, false);
  assert.equal((await list()).detailed.content, saved);
});

test('a cut-off answer is redone in halves instead of being saved', async () => {
  useNote(slides(6));
  useGemini((prompt) =>
    (prompt.match(/^Slide \d+$/gm) ?? []).length > 3
      ? { text: 'half an ans', candidates: [{ finishReason: 'MAX_TOKENS' }] }
      : answer(prompt)
  );
  const { material } = await generate('detailed');
  assert.doesNotMatch(material.content, /half an ans/);
  assert.equal(material.content.match(/^## TOPIC-/gm).length, 6);
});

test('a skipped slide is retried once and then reported', async () => {
  useNote(slides(3));
  useGemini((prompt) => answer(prompt).replace(/## TOPIC-2 [^]*?(?=## TOPIC-3)/, ''));
  const { material } = await generate('detailed');
  assert.deepEqual(material.missing, ['Slide 2']);
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /left out Slide 2/);
});

test('editing the note marks material outdated and discards unfinished work', async () => {
  await generate('exam');
  await step('detailed');
  note.content = slides(30);
  const materials = await list();
  assert.equal(materials.exam.outdated, true);
  assert.equal(materials.detailed.progress, null);
  const next = await (await step('detailed')).json();
  assert.equal(next.progress.completed, 1);
});

test('summaries saved before this feature still load', async () => {
  useNote('short note', {
    aiSummary: {
      overview: 'Old summary',
      mainConcepts: ['a'],
      importantPoints: ['b'],
      keyDefinitions: [],
      importantFacts: [],
      generatedAt: new Date('2026-12-01'),
    },
  });
  const materials = await list();
  assert.equal(materials.quick.summary.overview, 'Old summary');
  assert.equal(materials.quick.outdated, false);
  assert.equal(materials.detailed.content, '');
});

test('the original summary endpoint now covers a long note', async () => {
  const res = await fetch(`${base}/api/ai/notes/${note.id}/summary`, { method: 'POST', headers: auth() });
  assert.equal(res.status, 200);
  assert.ok((await res.json()).summary.importantTopics.includes('TOPIC-43'));
});

test('invalid modes, other users and anonymous requests are refused', async () => {
  const bad = await step('everything');
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /quick, detailed, exam/);
  assert.equal((await step('detailed', {}, auth(stranger))).status, 404);
  assert.equal((await fetch(url(), { headers: auth(stranger) })).status, 404);
  assert.equal((await step('detailed', {}, {})).status, 401);
  assert.equal((await fetch(url())).status, 401);
  assert.equal(prompts.length, 0);
  assert.equal(stored.size, 0);
});

test('regenerating keeps the replaced version', async () => {
  await generate('detailed');
  const first = (await list()).detailed.content;
  useGemini((prompt) => answer(prompt).replaceAll('Explained.', 'Second.'));
  await generate('detailed', { restart: true });
  const { detailed } = await list();
  assert.equal(detailed.previous.content, first);
  assert.match(detailed.content, /Second\./);
  assert.equal(detailed.coverage.readable.length, 43);
  assert.deepEqual(detailed.coverage.notMentioned, []);
});

test('unfinished work from an older prompt version starts over', async () => {
  await step('detailed');
  stored.get('detailed').draft.version = 1;
  assert.equal((await list()).detailed.progress, null);
  assert.equal((await (await step('detailed')).json()).progress.completed, 1);
});
