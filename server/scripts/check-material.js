/**
 * Read-only report on saved study material: how much of each document was read,
 * processed and saved. Prints titles and page numbers, never document text.
 * Run from the server folder: node scripts/check-material.js
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { coverageOf } from '../src/lib/coverage.js';
import { chunkText } from '../src/lib/chunking.js';
import { Note } from '../src/models/Note.js';
import { StudyMaterial } from '../src/models/StudyMaterial.js';

if (!process.env.MONGODB_URI) {
  console.error('MONGODB_URI is not set. Add it to server/.env first.');
  process.exit(1);
}

const ranges = (numbers) =>
  numbers.reduce((out, n) => {
    const last = out.at(-1);
    if (last && n === last[1] + 1) last[1] = n;
    else out.push([n, n]);
    return out;
  }, []).map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ') || 'none';

await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false });
try {
  for (const note of await Note.find().lean()) {
    const doc = await StudyMaterial.findOne({ note: note._id, mode: 'detailed' }).lean();
    const chunks = chunkText(note.content);
    const coverage = coverageOf(note, doc?.content);
    console.log(`\n${note.title} (${note.fileName ?? 'pasted text'})`);
    console.log(`  characters: ${note.content.length}, parts needed: ${chunks.length}`);
    if (coverage) {
      console.log(`  ${coverage.kind}s read: ${ranges(coverage.readable)} of ${coverage.totalKnown ? coverage.total : 'unknown total'}`);
      console.log(`  ${coverage.kind}s with no text: ${ranges(coverage.noText)}`);
    }
    console.log(`  saved Detailed Explanation: ${doc?.content ? `${doc.content.length} characters` : 'none'}`);
    if (doc?.content && coverage) console.log(`  not mentioned in it: ${ranges(coverage.notMentioned)}`);
    if (doc?.draft) console.log(`  unfinished: ${doc.draft.parts.length} of ${chunks.length} parts saved`);
  }
} finally {
  await mongoose.disconnect();
}
