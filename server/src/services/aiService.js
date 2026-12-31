import { InputError } from '../lib/noteText.js';
import { GeminiServiceError, generateJson } from './gemini.js';

export const DEFAULT_MAX_PROMPT_CHARS = 30_000;

/**
 * Ensures note content is a non-empty string before calling the AI service.
 */
export function assertNonEmptyNoteText(text) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new InputError('Cannot generate AI content from an empty note', 400);
  }
  return text.trim();
}

/**
 * Caps very large note text so prompts stay within reasonable token limits.
 */
export function truncateForPrompt(text, maxChars = DEFAULT_MAX_PROMPT_CHARS) {
  const clean = assertNonEmptyNoteText(text);
  if (clean.length <= maxChars) return clean;
  return clean.slice(0, maxChars).trimEnd();
}

/**
 * Validation helpers for AI-generated JSON payloads.
 */
export function ensurePlainObject(value, label = 'response') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new GeminiServiceError(`AI ${label} must be a JSON object.`, {
      status: 502,
      code: 'GEMINI_INVALID_RESPONSE',
    });
  }
  return value;
}

export function ensureNonEmptyString(value, label, maxLength = 2000) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new GeminiServiceError(`AI returned an invalid or empty ${label}.`, {
      status: 502,
      code: 'GEMINI_INVALID_RESPONSE',
    });
  }
  const trimmed = value.trim();
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength).trimEnd() : trimmed;
}

export function ensureStringArray(value, label, { minItems = 1, maxItems = 20, maxItemLength = 500 } = {}) {
  if (!Array.isArray(value)) {
    throw new GeminiServiceError(`AI ${label} must be an array.`, {
      status: 502,
      code: 'GEMINI_INVALID_RESPONSE',
    });
  }

  const cleaned = value
    .filter((item) => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => (item.length > maxItemLength ? item.slice(0, maxItemLength).trimEnd() : item));

  if (cleaned.length < minItems) {
    throw new GeminiServiceError(`AI returned too few items for ${label}.`, {
      status: 502,
      code: 'GEMINI_INVALID_RESPONSE',
    });
  }

  return cleaned.slice(0, maxItems);
}

/**
 * Removes duplicate items using a case-insensitive key function.
 */
export function dedupeByKey(items, getKey) {
  const seen = new Set();
  const result = [];
  for (const item of items) {
    const key = String(getKey(item) ?? '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

/**
 * Reusable orchestrator for requesting and validating structured JSON from Gemini.
 * Accepts an optional `generator` function so higher-level services and tests can mock Gemini easily.
 */
export async function requestStructuredJson({
  systemInstruction,
  prompt,
  validate,
  model,
  timeoutMs,
  temperature = 0.3,
  client,
  generator = generateJson,
} = {}) {
  if (typeof validate !== 'function') {
    throw new TypeError('requestStructuredJson requires a validate function');
  }

  const raw = await generator({
    systemInstruction,
    prompt,
    model,
    timeoutMs,
    temperature,
    client,
  });

  try {
    return validate(raw);
  } catch (err) {
    if (err instanceof GeminiServiceError) throw err;
    throw new GeminiServiceError('AI returned data that failed validation. Please try again.', {
      status: 502,
      code: 'GEMINI_INVALID_RESPONSE',
    });
  }
}

/**
 * Estimates a reasonable number of flashcards/questions from note length.
 */
function targetCount(noteLength, min, max, charsPerItem) {
  const estimated = Math.round(noteLength / charsPerItem);
  return Math.max(min, Math.min(max, estimated));
}

export function validateSummaryPayload(raw) {
  const obj = ensurePlainObject(raw, 'summary');
  const overview = ensureNonEmptyString(obj.overview, 'summary overview', 2000);
  const mainConcepts = ensureStringArray(obj.mainConcepts, 'mainConcepts', {
    minItems: 1,
    maxItems: 12,
    maxItemLength: 400,
  });
  const importantPoints = ensureStringArray(obj.importantPoints, 'importantPoints', {
    minItems: 1,
    maxItems: 15,
    maxItemLength: 500,
  });
  const importantFacts = ensureStringArray(obj.importantFacts, 'importantFacts', {
    minItems: 1,
    maxItems: 12,
    maxItemLength: 400,
  });

  if (!Array.isArray(obj.keyDefinitions)) {
    throw new GeminiServiceError('AI keyDefinitions must be an array.', {
      status: 502,
      code: 'GEMINI_INVALID_RESPONSE',
    });
  }

  const keyDefinitions = dedupeByKey(
    obj.keyDefinitions
      .filter((item) => item && typeof item === 'object' && !Array.isArray(item))
      .map((item) => {
        if (typeof item.term !== 'string' || !item.term.trim()) return null;
        if (typeof item.definition !== 'string' || !item.definition.trim()) return null;
        return {
          term: item.term.trim().slice(0, 120),
          definition: item.definition.trim().slice(0, 600),
        };
      })
      .filter(Boolean),
    (d) => d.term
  ).slice(0, 15);

  return {
    overview,
    mainConcepts,
    importantPoints,
    keyDefinitions,
    importantFacts,
    generatedAt: new Date(),
  };
}

export async function generateNoteSummary(noteContent, options = {}) {
  const cleanText = truncateForPrompt(noteContent);
  return requestStructuredJson({
    ...options,
    systemInstruction:
      'You are an expert study assistant. Return only valid JSON strictly matching the requested schema. Ground every fact strictly in the provided notes.',
    prompt: `Summarize the following study note into a structured JSON object with these exact keys:
{
  "overview": "2-4 sentence concise overview",
  "mainConcepts": ["concept 1", "concept 2"],
  "importantPoints": ["key takeaway 1", "key takeaway 2"],
  "keyDefinitions": [{ "term": "Term", "definition": "Clear definition" }],
  "importantFacts": ["fact to remember 1", "fact to remember 2"]
}

Study Note:
${cleanText}`,
    validate: validateSummaryPayload,
  });
}

export function validateFlashcardsPayload(raw) {
  const obj = ensurePlainObject(raw, 'flashcards');
  if (!Array.isArray(obj.flashcards)) {
    throw new GeminiServiceError('AI flashcards must be an array.', {
      status: 502,
      code: 'GEMINI_INVALID_RESPONSE',
    });
  }

  const cleaned = obj.flashcards
    .filter((card) => card && typeof card === 'object' && !Array.isArray(card))
    .map((card) => {
      if (typeof card.question !== 'string' || !card.question.trim()) return null;
      if (typeof card.answer !== 'string' || !card.answer.trim()) return null;
      return {
        question: card.question.trim().slice(0, 500),
        answer: card.answer.trim().slice(0, 1000),
      };
    })
    .filter(Boolean);

  const uniqueCards = dedupeByKey(cleaned, (card) => card.question).slice(0, 15);
  if (uniqueCards.length === 0) {
    throw new GeminiServiceError('AI returned no valid flashcards.', {
      status: 502,
      code: 'GEMINI_INVALID_RESPONSE',
    });
  }
  return uniqueCards;
}

export async function generateNoteFlashcards(noteContent, options = {}) {
  const cleanText = truncateForPrompt(noteContent);
  const count = targetCount(cleanText.length, 10, 15, 250);
  return requestStructuredJson({
    ...options,
    systemInstruction:
      'You are an expert educator creating study flashcards. Return only valid JSON. Keep answers concise, accurate, and grounded in the note.',
    prompt: `Generate ${count} unique flashcards (between 10 and 15 if the content supports it) from the study note below. Avoid duplicate or irrelevant questions.
Return a JSON object with this exact shape:
{
  "flashcards": [
    { "question": "Clear question?", "answer": "Concise, accurate answer." }
  ]
}

Study Note:
${cleanText}`,
    validate: validateFlashcardsPayload,
  });
}

export function validateQuizPayload(raw) {
  const obj = ensurePlainObject(raw, 'quiz');
  if (!Array.isArray(obj.questions)) {
    throw new GeminiServiceError('AI quiz questions must be an array.', {
      status: 502,
      code: 'GEMINI_INVALID_RESPONSE',
    });
  }

  const cleaned = obj.questions
    .filter((q) => q && typeof q === 'object' && !Array.isArray(q))
    .map((q) => {
      if (typeof q.question !== 'string' || !q.question.trim()) return null;
      if (!Array.isArray(q.options) || q.options.length !== 4) return null;
      const options = q.options.map((o) => (typeof o === 'string' ? o.trim().slice(0, 300) : ''));
      if (options.some((o) => !o)) return null;
      if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex > 3) return null;
      if (typeof q.explanation !== 'string' || !q.explanation.trim()) return null;
      return {
        question: q.question.trim().slice(0, 600),
        options,
        correctIndex: q.correctIndex,
        explanation: q.explanation.trim().slice(0, 1000),
      };
    })
    .filter(Boolean);

  const uniqueQuestions = dedupeByKey(cleaned, (q) => q.question).slice(0, 12);
  if (uniqueQuestions.length === 0) {
    throw new GeminiServiceError('AI returned no valid quiz questions.', {
      status: 502,
      code: 'GEMINI_INVALID_RESPONSE',
    });
  }
  return uniqueQuestions;
}

export async function generateNoteQuiz(noteContent, options = {}) {
  const cleanText = truncateForPrompt(noteContent);
  const count = targetCount(cleanText.length, 6, 10, 280);
  return requestStructuredJson({
    ...options,
    systemInstruction:
      'You are an expert quiz author. Return only valid JSON. Every question must have exactly 4 distinct options, one correctIndex (0-3), and a short explanation grounded in the note.',
    prompt: `Generate ${count} unique multiple-choice questions (aim for 10 if the note has enough detail) based strictly on the study note below.
Return a JSON object with this exact shape:
{
  "questions": [
    {
      "question": "Question text?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0,
      "explanation": "Short explanation of why the correct option is right."
    }
  ]
}

Study Note:
${cleanText}`,
    validate: validateQuizPayload,
  });
}

/**
 * Validates and scores a submitted array of answer indices on the backend.
 * Incomplete submissions (null / undefined / omitted entries) are treated as unanswered (incorrect).
 */
export function scoreQuizAttempt(questions, submittedAnswers) {
  if (!Array.isArray(submittedAnswers)) {
    throw new InputError('answers must be an array of option indices (0-3)', 400);
  }
  if (submittedAnswers.length > questions.length) {
    throw new InputError('answers cannot contain more items than quiz questions', 400);
  }

  const normalizedAnswers = questions.map((_, index) => {
    const value = submittedAnswers[index];
    if (value === undefined || value === null) return null;
    if (!Number.isInteger(value) || value < 0 || value > 3) {
      throw new InputError(`Invalid answer at index ${index}. Must be 0, 1, 2, 3, or null.`, 400);
    }
    return value;
  });

  let score = 0;
  for (let i = 0; i < questions.length; i++) {
    if (normalizedAnswers[i] === questions[i].correctIndex) {
      score += 1;
    }
  }

  return { normalizedAnswers, score };
}
