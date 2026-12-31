import { InputError, normalizeNoteText, validateNoteContent } from './noteText.js';

export const MAX_DECK_TITLE_CHARS = 120;
export const MAX_DECK_DESCRIPTION_CHARS = 500;
export const MAX_DECK_SUBJECT_CHARS = 80;
export const MAX_NOTE_TITLE_CHARS = 120;

/** Makes sure the request body is a plain JSON object. */
function requireObjectBody(body) {
  if (body === undefined || body === null) return {};
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw new InputError('Request body must be a JSON object');
  }
  return body;
}

/** A required text field: must be a non-empty string up to maxLength once trimmed. */
function requiredText(value, label, maxLength) {
  if (typeof value !== 'string') throw new InputError(`${label} must be a string`);
  const trimmed = value.trim();
  if (!trimmed) throw new InputError(`${label} cannot be empty`);
  if (trimmed.length > maxLength) {
    throw new InputError(`${label} must be ${maxLength} characters or fewer`);
  }
  return trimmed;
}

/** An optional text field: may be empty, but must be a string up to maxLength once trimmed. */
function optionalText(value, label, maxLength) {
  if (typeof value !== 'string') throw new InputError(`${label} must be a string`);
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new InputError(`${label} must be ${maxLength} characters or fewer`);
  }
  return trimmed;
}

/**
 * Builds the fields to $set on a deck. Only title, description and subject are allowed;
 * any other keys in the body are ignored, so callers can't change owner or timestamps.
 */
export function buildDeckUpdate(rawBody) {
  const body = requireObjectBody(rawBody);
  const update = {};
  if (body.title !== undefined) update.title = requiredText(body.title, 'title', MAX_DECK_TITLE_CHARS);
  if (body.description !== undefined) {
    update.description = optionalText(body.description, 'description', MAX_DECK_DESCRIPTION_CHARS);
  }
  if (body.subject !== undefined) {
    update.subject = optionalText(body.subject, 'subject', MAX_DECK_SUBJECT_CHARS);
  }
  if (Object.keys(update).length === 0) {
    throw new InputError('Provide at least one field to update: title, description or subject');
  }
  return update;
}

/** Builds the fields to $set on a note. Only title and content are allowed. */
export function buildNoteUpdate(rawBody) {
  const body = requireObjectBody(rawBody);
  const update = {};
  if (body.title !== undefined) update.title = requiredText(body.title, 'title', MAX_NOTE_TITLE_CHARS);
  if (body.content !== undefined) {
    if (typeof body.content !== 'string') throw new InputError('content must be a string');
    update.content = validateNoteContent(normalizeNoteText(body.content));
  }
  if (Object.keys(update).length === 0) {
    throw new InputError('Provide at least one field to update: title or content');
  }
  return update;
}
