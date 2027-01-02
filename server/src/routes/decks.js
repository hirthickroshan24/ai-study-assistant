import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { Deck } from '../models/Deck.js';
import { Note } from '../models/Note.js';
import { Flashcard } from '../models/Flashcard.js';
import { Quiz } from '../models/Quiz.js';
import { StudyMaterial } from '../models/StudyMaterial.js';
import { requireAuth } from '../middleware/auth.js';
import { buildDeckUpdate, buildNoteUpdate } from '../lib/updates.js';
import { recordActivity } from '../lib/activity.js';
import { intFromEnv } from '../lib/config.js';
import {
  InputError,
  MAX_PDF_UPLOAD_BYTES,
  notePayloadFromPaste,
  notePayloadFromPdf,
  notePayloadFromUpload,
} from '../lib/noteText.js';
import { notePayloadFromOffice } from '../lib/officeText.js';

const router = Router();
router.use(requireAuth); // Every deck route needs a logged-in user.

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_UPLOAD_BYTES, files: 1, fields: 5, fieldSize: 10_000, parts: 6 },
});

/** Runs multer for an optional "file" field, and maps its errors to clean JSON responses. */
function optionalFile(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res
        .status(413)
        .json({ error: `File must be ${MAX_PDF_UPLOAD_BYTES / (1024 * 1024)} MB or smaller` });
    }
    return res.status(400).json({ error: 'Could not read the uploaded file' });
  });
}

/** Picks the extractor for an uploaded file by its extension. */
function notePayloadFromFile(file) {
  const ext = path.extname(path.basename(file.originalname || '')).toLowerCase();
  if (ext === '.pdf') return notePayloadFromPdf(file);
  if (ext === '.docx' || ext === '.pptx') return notePayloadFromOffice(file);
  if (ext === '.txt' || ext === '.md') return notePayloadFromUpload(file);
  const legacy = ext === '.doc' || ext === '.ppt' ? `Old ${ext} files are not supported. ` : '';
  throw new InputError(`${legacy}Supported files are .pdf, .docx, .pptx, .txt and .md`, 415);
}

// Caps apply to new items only; anything already saved stays as it is.
const deckLimit = () => intFromEnv('MAX_DECKS_PER_USER', 30);
const noteLimit = () => intFromEnv('MAX_NOTES_PER_DECK', 50);

const isObjectId = (value) => /^[a-f\d]{24}$/i.test(value);

// POST /api/decks  { title, description?, subject? }
router.post('/', async (req, res, next) => {
  try {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    if (!title) return res.status(400).json({ error: 'title is required' });
    const description = typeof req.body?.description === 'string' ? req.body.description : '';
    const subject = typeof req.body?.subject === 'string' ? req.body.subject : '';
    if ((await Deck.countDocuments({ owner: req.user._id })) >= deckLimit()) {
      return res.status(403).json({
        error: `You can have up to ${deckLimit()} decks. Delete one to make room.`,
        code: 'DECK_LIMIT',
      });
    }
    const deck = await Deck.create({ owner: req.user._id, title, description, subject });
    return res.status(201).json({ deck });
  } catch (err) {
    if (err.name === 'ValidationError') return res.status(400).json({ error: err.message });
    return next(err);
  }
});

// GET /api/decks  (newest first)
router.get('/', async (req, res, next) => {
  try {
    const decks = await Deck.find({ owner: req.user._id }).sort({ updatedAt: -1 });
    return res.json({ decks });
  } catch (err) {
    return next(err);
  }
});

// GET /api/decks/:id  (deck plus its notes)
router.get('/:id', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(404).json({ error: 'Deck not found' });
    const deck = await Deck.findOne({ _id: req.params.id, owner: req.user._id });
    if (!deck) return res.status(404).json({ error: 'Deck not found' });
    const notes = await Note.find({ deck: deck._id, owner: req.user._id }).sort({ createdAt: 1 });
    return res.json({ deck, notes });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/decks/:id  { title?, description?, subject? }
router.patch('/:id', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(404).json({ error: 'Deck not found' });
    const update = buildDeckUpdate(req.body);
    const deck = await Deck.findOneAndUpdate(
      { _id: req.params.id, owner: req.user._id },
      { $set: update },
      { returnDocument: 'after', runValidators: true }
    );
    if (!deck) return res.status(404).json({ error: 'Deck not found' });
    return res.json({ deck });
  } catch (err) {
    if (err instanceof InputError) return res.status(err.status).json({ error: err.message });
    if (err.name === 'ValidationError') return res.status(400).json({ error: err.message });
    return next(err);
  }
});

// DELETE /api/decks/:id  (also deletes its notes)
router.delete('/:id', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(404).json({ error: 'Deck not found' });
    const result = await Deck.deleteOne({ _id: req.params.id, owner: req.user._id });
    if (result.deletedCount === 0) return res.status(404).json({ error: 'Deck not found' });
    await Note.deleteMany({ deck: req.params.id, owner: req.user._id });
    await Flashcard.deleteMany({ deck: req.params.id, owner: req.user._id });
    await Quiz.deleteMany({ deck: req.params.id, owner: req.user._id });
    await StudyMaterial.deleteMany({ deck: req.params.id, owner: req.user._id });
    return res.status(204).end();
  } catch (err) {
    return next(err);
  }
});

// POST /api/decks/:id/notes
// Either JSON { title?, content } (paste) or multipart form with a "file" field
// (.pdf, .docx, .pptx, .txt or .md).
router.post('/:id/notes', optionalFile, async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(404).json({ error: 'Deck not found' });
    const deckExists = await Deck.exists({ _id: req.params.id, owner: req.user._id });
    if (!deckExists) return res.status(404).json({ error: 'Deck not found' });

    if ((await Note.countDocuments({ deck: req.params.id, owner: req.user._id })) >= noteLimit()) {
      return res.status(403).json({
        error: `A deck can hold up to ${noteLimit()} notes. Delete one or use another deck.`,
        code: 'NOTE_LIMIT',
      });
    }

    let fields;
    if (req.file) {
      fields = await notePayloadFromFile(req.file);
    } else {
      fields = notePayloadFromPaste(req.body);
    }
    const note = await Note.create({ ...fields, deck: req.params.id, owner: req.user._id });
    await recordActivity({ owner: req.user._id, type: 'note_created', deck: note.deck, title: note.title });
    return res.status(201).json({ note });
  } catch (err) {
    if (err instanceof InputError) return res.status(err.status).json({ error: err.message });
    if (err.name === 'ValidationError') return res.status(400).json({ error: err.message });
    return next(err);
  }
});

// PATCH /api/decks/:id/notes/:noteId  { title?, content? }
router.patch('/:id/notes/:noteId', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id) || !isObjectId(req.params.noteId)) {
      return res.status(404).json({ error: 'Note not found' });
    }
    const update = buildNoteUpdate(req.body);
    const note = await Note.findOneAndUpdate(
      { _id: req.params.noteId, deck: req.params.id, owner: req.user._id },
      // Edited text no longer matches the uploaded file's page count.
      { $set: update, ...(update.content ? { $unset: { sourcePages: 1 } } : {}) },
      { returnDocument: 'after', runValidators: true }
    );
    if (!note) return res.status(404).json({ error: 'Note not found' });
    return res.json({ note });
  } catch (err) {
    if (err instanceof InputError) return res.status(err.status).json({ error: err.message });
    if (err.name === 'ValidationError') return res.status(400).json({ error: err.message });
    return next(err);
  }
});

// DELETE /api/decks/:id/notes/:noteId
router.delete('/:id/notes/:noteId', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id) || !isObjectId(req.params.noteId)) {
      return res.status(404).json({ error: 'Note not found' });
    }
    const result = await Note.deleteOne({
      _id: req.params.noteId,
      deck: req.params.id,
      owner: req.user._id,
    });
    if (result.deletedCount === 0) return res.status(404).json({ error: 'Note not found' });
    await Flashcard.deleteMany({ note: req.params.noteId, owner: req.user._id });
    await Quiz.deleteMany({ note: req.params.noteId, owner: req.user._id });
    await StudyMaterial.deleteMany({ note: req.params.noteId, owner: req.user._id });
    return res.status(204).end();
  } catch (err) {
    return next(err);
  }
});

export default router;
