import { GoogleGenAI } from '@google/genai';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * Safe error class for Gemini failures.
 * Never includes API keys, raw SDK stacks, or sensitive request content.
 */
export class GeminiServiceError extends Error {
  constructor(message, { status = 502, code = 'GEMINI_UPSTREAM_ERROR' } = {}) {
    super(message);
    this.name = 'GeminiServiceError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Returns centralized, server-side Gemini configuration from environment variables.
 */
export function getGeminiConfig(env = process.env) {
  const apiKey = typeof env.GEMINI_API_KEY === 'string' ? env.GEMINI_API_KEY.trim() : '';
  const model =
    typeof env.GEMINI_MODEL === 'string' && env.GEMINI_MODEL.trim()
      ? env.GEMINI_MODEL.trim()
      : DEFAULT_GEMINI_MODEL;

  const rawTimeout = Number(env.GEMINI_TIMEOUT_MS);
  const timeoutMs =
    Number.isFinite(rawTimeout) && rawTimeout > 0 ? Math.floor(rawTimeout) : DEFAULT_TIMEOUT_MS;

  return { apiKey, model, timeoutMs };
}

// Allows unit tests to inject a fake client factory without making real API calls.
let customClientFactory = null;

export function setGeminiClientFactory(factory) {
  customClientFactory = factory;
}

export function resetGeminiClientFactory() {
  customClientFactory = null;
}

export function createGeminiClient(apiKey) {
  if (customClientFactory) {
    return customClientFactory(apiKey);
  }
  if (!apiKey) {
    throw new GeminiServiceError('Gemini AI is not configured on the server.', {
      status: 503,
      code: 'GEMINI_NOT_CONFIGURED',
    });
  }
  return new GoogleGenAI({ apiKey });
}

/**
 * Converts SDK / network errors into clean, client-safe GeminiServiceError instances.
 */
export function mapGeminiError(err) {
  if (err instanceof GeminiServiceError) return err;

  const status = Number(err?.status ?? err?.statusCode ?? err?.code);
  const message = String(err?.message ?? '');

  if (err?.name === 'AbortError' || /timeout|timed out/i.test(message)) {
    return new GeminiServiceError('AI service timed out. Please try again.', {
      status: 504,
      code: 'GEMINI_TIMEOUT',
    });
  }

  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(message)) {
    return new GeminiServiceError('AI rate limit reached. Please wait a moment and try again.', {
      status: 429,
      code: 'GEMINI_RATE_LIMIT',
    });
  }

  if (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|invalid api key|unauthorized|permission denied/i.test(message)
  ) {
    return new GeminiServiceError('AI service authentication failed. Check server configuration.', {
      status: 502,
      code: 'GEMINI_AUTH_ERROR',
    });
  }

  if (
    status === 404 ||
    /NOT_FOUND|no longer available|model.*not found/i.test(message)
  ) {
    return new GeminiServiceError('Configured AI model is unavailable. Check server configuration.', {
      status: 502,
      code: 'GEMINI_MODEL_NOT_FOUND',
    });
  }

  if (
    status === 503 ||
    /UNAVAILABLE|high demand|overloaded|temporarily busy/i.test(message)
  ) {
    return new GeminiServiceError('AI service is temporarily busy. Please try again.', {
      status: 503,
      code: 'GEMINI_SERVICE_UNAVAILABLE',
    });
  }

  return new GeminiServiceError('AI service failed to generate a response. Please try again.', {
    status: 502,
    code: 'GEMINI_UPSTREAM_ERROR',
  });
}

function withTimeout(promise, timeoutMs) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error('Request timed out');
      err.name = 'AbortError';
      reject(err);
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timer);
  });
}

/**
 * Parses a JSON string returned by Gemini, safely stripping optional markdown fences.
 */
export function parseJsonResponse(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new GeminiServiceError('AI returned an empty response.', {
      status: 502,
      code: 'GEMINI_INVALID_RESPONSE',
    });
  }

  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  try {
    return JSON.parse(cleaned);
  } catch {
    throw new GeminiServiceError('AI returned invalid JSON. Please try again.', {
      status: 502,
      code: 'GEMINI_INVALID_RESPONSE',
    });
  }
}

// Runs just before every real request to Gemini. Used for the daily usage limits.
let beforeCall = async () => {};

export function setBeforeGeminiCall(hook) {
  beforeCall = hook;
}

/**
 * Sends a prompt to Gemini and returns the generated text.
 * Supports dependency injection via `client` for automated tests.
 */
export async function generateText({
  prompt,
  systemInstruction,
  responseMimeType,
  temperature = 0.4,
  model,
  timeoutMs,
  client,
  env = process.env,
  maxOutputTokens,
  failOnTruncation = false,
} = {}) {
  if (typeof prompt !== 'string' || !prompt.trim()) {
    throw new GeminiServiceError('Prompt cannot be empty.', {
      status: 400,
      code: 'GEMINI_INVALID_REQUEST',
    });
  }

  const config = getGeminiConfig(env);
  const resolvedModel = model?.trim() || config.model;
  const resolvedTimeout = timeoutMs ?? config.timeoutMs;
  const ai = client ?? createGeminiClient(config.apiKey);

  const requestConfig = { temperature };
  if (systemInstruction) requestConfig.systemInstruction = systemInstruction;
  if (responseMimeType) requestConfig.responseMimeType = responseMimeType;
  if (maxOutputTokens) requestConfig.maxOutputTokens = maxOutputTokens;

  await beforeCall();

  try {
    const response = await withTimeout(
      ai.models.generateContent({
        model: resolvedModel,
        contents: prompt,
        config: requestConfig,
      }),
      resolvedTimeout
    );

    // A cut-off answer must not be saved as if it were complete. Gemini can also stop
    // early for other reasons (for example RECITATION or SAFETY) with partial text.
    const finishReason = response?.candidates?.[0]?.finishReason;
    if (failOnTruncation && finishReason && finishReason !== 'STOP') {
      throw new GeminiServiceError('AI response was cut off. Please try again.', {
        status: 502,
        code: 'GEMINI_TRUNCATED',
      });
    }

    const text = typeof response?.text === 'string' ? response.text : '';
    if (!text.trim()) {
      throw new GeminiServiceError('AI returned an empty response.', {
        status: 502,
        code: 'GEMINI_INVALID_RESPONSE',
      });
    }
    return text;
  } catch (err) {
    throw mapGeminiError(err);
  }
}

/**
 * Sends a prompt expecting a JSON response from Gemini and parses it safely.
 */
export async function generateJson(options = {}) {
  const rawText = await generateText({
    ...options,
    responseMimeType: 'application/json',
  });
  return parseJsonResponse(rawText);
}
