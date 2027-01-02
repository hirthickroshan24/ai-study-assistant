import { missingReferences } from './chunking.js';

const MARKER = /^(Slide|Page) (\d+)$/gm;

/**
 * Which slides or pages were read from the file, and which of those the notes
 * never mention. Returns null for documents without numbering.
 */
export function coverageOf(note, notes = '') {
  const found = [...String(note.content).matchAll(MARKER)];
  if (!found.length) return null;
  const kind = found[0][1];
  const readable = [...new Set(found.filter((m) => m[1] === kind).map((m) => Number(m[2])))].sort((a, b) => a - b);
  // Notes uploaded before page counts were stored can only show gaps, not missing pages at the end.
  const total = Math.max(note.sourcePages ?? 0, readable.at(-1));
  const have = new Set(readable);
  const noText = Array.from({ length: total }, (_, i) => i + 1).filter((n) => !have.has(n));
  const notMentioned = notes
    ? missingReferences(notes, readable.map((number) => ({ kind, number }))).map((r) => Number(r.split(' ')[1]))
    : null;
  return { kind, total, totalKnown: Boolean(note.sourcePages), readable, noText, notMentioned };
}
