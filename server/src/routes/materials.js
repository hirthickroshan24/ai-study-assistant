import { createHash } from 'node:crypto';
import { StudyMaterial } from '../models/StudyMaterial.js';
import { recordActivity } from '../lib/activity.js';
import { coverageOf } from '../lib/coverage.js';
import { GeminiServiceError } from '../services/gemini.js';
import { MODES, PROMPT_VERSION, RETRYABLE_CODES, assemble, planSteps, runStep } from '../services/studyService.js';

const hashOf = (text) => createHash('sha256').update(text).digest('hex');
const RATE_LIMIT_WAIT_SECONDS = 30;

const currentDraft = (doc, hash) =>
  Boolean(doc?.draft && doc.draft.sourceHash === hash && doc.draft.version === PROMPT_VERSION);

function progressOf(note, doc, mode) {
  if (!currentDraft(doc, hashOf(note.content))) return null;
  return { completed: doc.draft.parts.length, total: planSteps(note.content, mode).total };
}

function describe(note, doc, mode) {
  const hash = hashOf(note.content);
  if (mode === 'quick') {
    const summary = note.aiSummary ?? null;
    return {
      summary,
      // Summaries saved before this feature have no hash, so they are not flagged.
      outdated: Boolean(summary && doc?.sourceHash && doc.sourceHash !== hash && doc.generatedAt >= summary.generatedAt),
      progress: progressOf(note, doc, mode),
    };
  }
  return {
    content: doc?.content || '',
    missing: doc?.missing ?? [],
    generatedAt: doc?.generatedAt ?? null,
    outdated: Boolean(doc?.content && doc.sourceHash !== hash),
    progress: progressOf(note, doc, mode),
    coverage: coverageOf(note, mode === 'detailed' && doc?.sourceHash === hash ? doc.content : ''),
    previous: doc?.previousContent
      ? { content: doc.previousContent, generatedAt: doc.previousGeneratedAt }
      : null,
  };
}

/** Registers the study-material routes. loadOwnedNote enforces note and deck ownership. */
export function materialRoutes(router, loadOwnedNote, handleError) {
  router.get('/notes/:noteId/materials', async (req, res, next) => {
    try {
      const note = await loadOwnedNote(req.params.noteId, req.user._id);
      if (!note) return res.status(404).json({ error: 'Note not found' });
      const docs = await StudyMaterial.find({ note: note._id, owner: req.user._id });
      const materials = Object.fromEntries(
        MODES.map((mode) => [mode, describe(note, docs.find((d) => d.mode === mode), mode)])
      );
      return res.json({ materials });
    } catch (err) {
      return handleError(err, res, next);
    }
  });

  // POST runs ONE step, so long documents never depend on one long request.
  // The client repeats it until done. { restart: true } throws away unfinished work.
  router.post('/notes/:noteId/materials/:mode', async (req, res, next) => {
    try {
      const { mode } = req.params;
      if (!MODES.includes(mode)) {
        return res.status(400).json({ error: `mode must be one of: ${MODES.join(', ')}` });
      }
      const note = await loadOwnedNote(req.params.noteId, req.user._id);
      if (!note) return res.status(404).json({ error: 'Note not found' });

      const { total } = planSteps(note.content, mode);
      const sourceHash = hashOf(note.content);
      const doc =
        (await StudyMaterial.findOne({ note: note._id, owner: req.user._id, mode })) ??
        new StudyMaterial({ owner: req.user._id, deck: note.deck, note: note._id, mode });

      // Unfinished work for an older version of the note cannot be reused.
      if (req.body?.restart === true || !currentDraft(doc, sourceHash)) {
        doc.draft = { sourceHash, version: PROMPT_VERSION, parts: [] };
      }

      const part = await runStep({ content: note.content, mode, parts: doc.draft.parts });
      doc.draft.parts.push(part);
      const completed = doc.draft.parts.length;

      if (completed < total) {
        await doc.save();
        return res.json({ done: false, progress: { completed, total } });
      }

      const result = assemble(mode, doc.draft.parts);
      if (mode === 'quick') {
        note.aiSummary = result.summary;
        await note.save();
      } else {
        if (doc.content) {
          doc.previousContent = doc.content;
          doc.previousGeneratedAt = doc.generatedAt;
        }
        doc.content = result.content;
        doc.missing = result.missing;
      }
      doc.sourceHash = sourceHash;
      doc.generatedAt = new Date();
      doc.draft = null;
      await doc.save();
      await recordActivity({ owner: req.user._id, type: 'summary_generated', deck: note.deck, title: note.title });

      return res.json({
        done: true,
        progress: { completed, total },
        material: describe(note, doc, mode),
        ...(mode === 'quick' ? { note } : {}),
      });
    } catch (err) {
      if (err?.name === 'VersionError' || err?.code === 11000) {
        return res.status(409).json({ error: 'This is already being generated in another tab.' });
      }
      if (err instanceof GeminiServiceError) {
        return res.status(err.status).json({
          error: err.message,
          retryable: RETRYABLE_CODES.includes(err.code),
          ...(err.code === 'GEMINI_RATE_LIMIT' ? { retryAfter: RATE_LIMIT_WAIT_SECONDS } : {}),
        });
      }
      return handleError(err, res, next);
    }
  });
}
