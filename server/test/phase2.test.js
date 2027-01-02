import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AI_LABEL, UNTESTED, labelAdditions } from '../src/lib/aiMarks.js';
import { coverageOf } from '../src/lib/coverage.js';
import { chunkText } from '../src/lib/chunking.js';
import { notePayloadFromPdf } from '../src/lib/noteText.js';
import { notePayloadFromOffice } from '../src/lib/officeText.js';
import { EXAM_SECTIONS, assemble, mergeExam, planSteps, runStep } from '../src/services/studyService.js';
import { generateText, resetGeminiClientFactory, setGeminiClientFactory } from '../src/services/gemini.js';

process.env.GEMINI_API_KEY ??= 'test-gemini-key';

const SOURCE = 'Slide 1\ncontract Counter {\n    uint public count;\n}';

test('marked additions are labelled and original text is untouched', () => {
  const out = labelAdditions('## A (Slide 1)\nFrom the slide.\n\n[[AI]]\nAn analogy.\n[[/AI]]\nMore.', SOURCE);
  assert.match(out, new RegExp(`> \\*\\*${AI_LABEL}\\*\\*\\n>\\n> An analogy\\.`));
  assert.match(out, /^## A \(Slide 1\)\nFrom the slide\./);
  assert.doesNotMatch(out, /\[\[/);
  assert.match(out, /\n\nMore\.$/);
});

test('code not found in the document is labelled and marked untested', () => {
  const out = labelAdditions('```solidity\nfunction invented() public { total += 1; }\n```', SOURCE);
  assert.ok(out.includes(AI_LABEL) && out.includes(UNTESTED));
});

test('code copied from the document is not labelled', () => {
  const md = '```solidity\ncontract Counter {\n  uint public count;\n}\n```';
  assert.equal(labelAdditions(md, SOURCE), md);
});

test('unclosed blocks and fences never swallow the next topic', () => {
  const out = labelAdditions('[[AI]]\nExtra.\n## Next topic\nOriginal.', SOURCE);
  assert.match(out, /\n## Next topic\nOriginal\.$/);
  const fence = labelAdditions('```\ncontract Counter {', SOURCE);
  assert.equal(fence.match(/```/g).length, 2);
});

test('coverage lists unread pages and pages the notes never mention', () => {
  const note = { content: 'Page 1\nalpha\n\nPage 2\nbeta\n\nPage 3\ngamma', sourcePages: 5 };
  const coverage = coverageOf(note, '## T (Pages 1-2)');
  assert.deepEqual(coverage.readable, [1, 2, 3]);
  assert.deepEqual(coverage.noText, [4, 5]);
  assert.deepEqual(coverage.notMentioned, [3]);
  assert.equal(coverageOf({ content: 'plain text' }), null);
});

test('a PDF remembers how many pages it had, including unreadable ones', async () => {
  const file = { originalname: 'a.pdf', mimetype: 'application/pdf', buffer: Buffer.from('%PDF-1.7') };
  const extractor = async (_buffer, info) => {
    info.pages = 20;
    return 'Page 1\nText';
  };
  assert.equal((await notePayloadFromPdf(file, { extractor })).sourcePages, 20);
});

test('a PPTX keeps slide numbers in order and records the slide count', () => {
  const buffer = readFileSync(new URL('./fixtures/sample.pptx', import.meta.url));
  const payload = notePayloadFromOffice({ originalname: 'sample.pptx', buffer });
  const numbers = [...payload.content.matchAll(/^Slide (\d+)$/gm)].map((m) => Number(m[1]));
  assert.deepEqual(numbers, [...numbers].sort((a, b) => a - b));
  assert.ok(payload.sourcePages >= numbers.at(-1));
});

const content = Array.from({ length: 30 }, (_, i) => `Page ${i + 1}\n${`word${i + 1} `.repeat(150)}`).join('\n\n');

test('every part of a long document is generated, saved and in page order', async (t) => {
  t.after(resetGeminiClientFactory);
  setGeminiClientFactory(() => ({
    models: {
      generateContent: async ({ contents }) => ({
        text: [...contents.matchAll(/^Page (\d+)$/gm)].map((m) => `## Topic (Page ${m[1]})\nText`).join('\n\n'),
        candidates: [{ finishReason: 'STOP' }],
      }),
    },
  }));
  const { total } = planSteps(content, 'detailed');
  assert.equal(total, chunkText(content).length);
  assert.ok(total > 2);
  const parts = [];
  while (parts.length < total) parts.push(await runStep({ content, mode: 'detailed', parts }));
  const result = assemble('detailed', parts);
  const pages = [...result.content.matchAll(/\(Page (\d+)\)/g)].map((m) => Number(m[1]));
  assert.deepEqual(pages, Array.from({ length: 30 }, (_, i) => i + 1));
  assert.deepEqual(result.missing, []);
});

test('an answer stopped early for any reason is not accepted as complete', async (t) => {
  t.after(resetGeminiClientFactory);
  for (const finishReason of ['MAX_TOKENS', 'RECITATION', 'SAFETY', 'OTHER']) {
    setGeminiClientFactory(() => ({
      models: { generateContent: async () => ({ text: 'Pages 1-3 only', candidates: [{ finishReason }] }) },
    }));
    await assert.rejects(generateText({ prompt: 'x', failOnTruncation: true }), { code: 'GEMINI_TRUNCATED' });
  }
});

test('prompts ask for the new study content', async (t) => {
  t.after(resetGeminiClientFactory);
  const prompts = [];
  setGeminiClientFactory(() => ({
    models: { generateContent: async ({ contents }) => (prompts.push(contents), { text: 'ok' }) },
  }));
  await runStep({ content: SOURCE, mode: 'detailed', parts: [] });
  await runStep({ content: SOURCE, mode: 'exam', parts: [] });
  for (const wanted of ['line by line', 'Common mistakes', 'real-world example', '[[AI]]', 'LaTeX']) {
    assert.ok(prompts[0].includes(wanted), wanted);
  }
  for (const wanted of ['2-mark', '5-mark', '10-mark', 'Output prediction', 'Code tracing', 'Programming questions']) {
    assert.ok(prompts.at(-1).includes(wanted), wanted);
  }
});

test('the mark sections are merged across parts in order', () => {
  const merged = mergeExam([
    '## 10-mark questions\n**Q:** C?\n\n## 2-mark questions\n**Q:** A?',
    '## 2-mark questions\n**Q:** B?\n\n## 5-mark questions\n**Q:** D?',
  ]);
  assert.deepEqual([...merged.matchAll(/^## (.+)$/gm)].map((m) => m[1]), ['2-mark questions', '5-mark questions', '10-mark questions']);
  assert.ok(merged.indexOf('A?') < merged.indexOf('B?'));
  assert.ok(EXAM_SECTIONS.includes('Code tracing'));
});
