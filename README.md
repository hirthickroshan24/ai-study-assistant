# AI Study Assistant

A full-stack web application that helps students turn lecture notes (pasted text, `.txt`, `.md`, `.docx`, `.pptx`, or text-based `.pdf` files) into structured **AI summaries**, **interactive flashcards**, and **multiple-choice quizzes** powered by **Google Gemini** and persisted in **MongoDB Atlas**.

---

## Problem Statement

Students often accumulate long, unstructured lecture notes across multiple courses. Reviewing raw text passively makes it hard to identify key definitions, test recall, and track progress before exams.

## Solution

AI Study Assistant organizes study material into user-owned **Decks** and **Notes**, then uses **Google Gemini** on the backend to generate:

1. **Study Notes in three modes** — a Quick Overview, a Detailed Explanation of the whole document (with code explained line by line), and Exam Preparation.
2. **Flashcards** — 10–15 deduplicated question/answer cards per note with click-to-reveal study mode.
3. **Multiple-Choice Quizzes** — Server-scored quizzes where correct answers and explanations stay hidden until submission, plus persistent quiz history.

---

## Main Features

- **Dashboard & Progress:** Real statistics from saved data: streaks, daily goals, cards due, quiz average, 14-day activity and card mastery.
- **Spaced Repetition:** Rate cards Again / Hard / Good / Easy; an SM-2 style scheduler sets the next review date.
- **Bookmarks, Search & History:** Bookmark flashcards, search and filter decks, and browse past quiz results and study activity.
- **Responsive UI:** Sidebar layout on desktop, slide-out menu on tablet and mobile.
- **Authentication & Sessions:** Registration, bcrypt password hashing, JWT Bearer auth, protected routes, and session restore on refresh.
- **Study Decks:** Create, list, inline edit, and delete decks (with inline Cancel / Confirm Delete confirmation).
- **Study Notes & Uploads:** Paste text or upload UTF-8 `.txt`/`.md` (up to `1 MB`) and text-based `.pdf`, `.docx` and `.pptx` files (up to `10 MB`). Inline edit and delete.
- **Study note quality:** Detailed notes aim for plain explanations, worked examples and common mistakes; Exam Preparation has 2, 5 and 10-mark questions, output prediction, code tracing and programming questions. AI additions are boxed and labelled, and the original slide or page text is shown separately.
- **Maths:** LaTeX is rendered with KaTeX.
- **Coverage report:** shows which pages or slides were read and mentioned. For saved data, run `node scripts/check-material.js` in `server/` (read-only).
- **AI Study Notes:** Three modes, each saved and regenerated separately. Long notes are processed in parts of about 8,000 characters, with progress saved so an interrupted job can resume.
- **AI Flashcards:** Generate, view one card at a time, reveal answers, navigate Previous/Next, and safely regenerate (old cards are preserved if generation fails).
- **AI Quizzes & History:** Generate MCQs, track unanswered questions, submit for server-side scoring, review explanations after submission, and view past attempts on the dashboard.
- **Cascade Cleanup:** Deleting a deck or note removes its associated flashcards and quizzes strictly for the owning user.

> **Limitation:** Scanned / image-only PDFs are **not** supported (OCR is not implemented). Uploads with no extractable text return HTTP `422`.

---

## Security and limits

- Sign-in: 10 wrong passwords per email and IP (30 per IP) every 15 minutes. Sign-up: 10 per IP per hour. API: 300 requests per IP every 15 minutes.
- AI: 30 Gemini calls per user and 400 in total per day (resets at midnight US Pacific), 10 AI requests per user per minute.
- Storage: 30 decks per user and 50 notes per deck (existing items are never removed).
- Expired sessions return you to sign-in, then back to the page you were on.
- `/api/health` reports that the server is up; `/api/health/ready` also checks the database.

All numbers can be changed in `server/.env` (see `server/.env.example`).

## Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 19, Vite 6, Tailwind CSS v4, React Router 7 |
| **Backend** | Node.js (>=20.19, native ESM), Express 4, Multer 2 |
| **Database** | MongoDB Atlas, Mongoose 9 |
| **Auth & Security** | `bcryptjs`, `jsonwebtoken` (JWT, 7-day expiry), CORS |
| **AI** | Google Gemini API via official `@google/genai` SDK (`gemini-3.5-flash-lite`) |
| **PDF Extraction** | `unpdf` (native ESM, zero native/canvas dependencies) |
| **Word & PowerPoint Extraction** | `fflate` (unzip) and `@xmldom/xmldom` (XML parsing) |
| **Testing** | Node.js built-in test runner (`node --test`) |

---

## Application Architecture

```mermaid
flowchart LR
  User["Browser (React + Vite + Tailwind)"] -->|Bearer JWT / HTTPS| API["Express API (Node.js)"]
  API -->|Mongoose ODM| DB["MongoDB Atlas"]
  API -->|"@google/genai SDK"| Gemini["Google Gemini API"]
  API -->|"unpdf (in-memory)"| PDF["PDF Text Extractor"]
```

### Backend Architecture (`server/`)

```text
server/
  src/
    index.js               Entry point: loads env, connects DB, starts server
    app.js                 Express app factory (CORS, JSON, routes, error handler)
    config/db.js           MongoDB connection helper
    middleware/auth.js     signToken() and requireAuth JWT middleware
    lib/
      noteText.js          Paste, .txt/.md, and .pdf validation + unpdf extraction
      officeText.js        .docx/.pptx validation and text extraction
      updates.js           Whitelisted PATCH validators for decks and notes
    models/
      User.js              User account schema
      Deck.js              Study deck schema
      Note.js              Note schema (with embedded aiSummary subdocument)
      Flashcard.js         Flashcard schema
      Quiz.js              Quiz schema (toPublicJSON / toResultJSON)
    services/
      gemini.js            Centralized @google/genai client, timeout & error mapping
      aiService.js         Prompts, JSON validators, dedup, quiz scorer
    routes/
      auth.js              /api/auth/*
      decks.js             /api/decks/* (includes note upload + cascade cleanup)
      ai.js                /api/ai/notes/:noteId/*
      quizzes.js           /api/quizzes/*
  test/                    Automated unit & route tests (Gemini mocked)
```

### Frontend Architecture (`client/`)

```text
client/
  vercel.json              SPA rewrite rule for client-side routes
  src/
    main.jsx               Mounts BrowserRouter and AuthProvider
    App.jsx                Routes: /login, /signup, /, /decks/:deckId
    lib/api.js             Shared fetch wrapper (Bearer token, JSON & FormData)
    context/AuthContext.jsx  Session state, login, register, logout, /api/auth/me
    components/
      Navbar.jsx           Branding, streak badge, user name, logout
      ProtectedRoute.jsx   Redirects unauthenticated visitors to /login
      SummaryPanel.jsx     Structured AI summary viewer + generate/regenerate
      FlashcardPanel.jsx   Interactive single-card flashcard viewer
      QuizPanel.jsx        Active quiz + post-submission score & explanations
      QuizHistoryPanel.jsx Past submitted quiz attempts on the dashboard
    pages/
      LoginPage.jsx
      SignupPage.jsx
      DashboardPage.jsx    Deck grid, CRUD forms, quiz history
      DeckDetailPage.jsx   Note paste/upload, AI Study Studio, note list
```

---

## AI Integration Explanation

All Gemini calls happen **exclusively on the backend** via two modules:

- **`server/src/services/gemini.js`** — Initializes `@google/genai` using `GEMINI_API_KEY` and `GEMINI_MODEL` (default: `gemini-3.5-flash-lite`), enforces request timeouts (`GEMINI_TIMEOUT_MS`), parses JSON safely (stripping optional markdown fences), and maps errors into clean, non-leaking `GeminiServiceError` responses:
  - Missing key → `503 GEMINI_NOT_CONFIGURED`
  - Rate limit / quota → `429 GEMINI_RATE_LIMIT`
  - Timeout → `504 GEMINI_TIMEOUT`
  - Unavailable / high demand → `503 GEMINI_SERVICE_UNAVAILABLE`
  - Deprecated / missing model → `502 GEMINI_MODEL_NOT_FOUND`
  - Auth / upstream / invalid JSON → `502`
- **`server/src/services/aiService.js`** — Builds strict JSON prompts grounded in the note content, validates every field before saving, deduplicates definitions/questions/cards case-insensitively, and computes quiz scores on the server.

---

## MongoDB Data Models

- **`User`:** `name`, `email` (unique, lowercase), `passwordHash` (`select: false`), `streak`, `lastStudiedAt`, timestamps.
- **`Deck`:** `owner` (ref `User`, indexed), `title`, `description`, `subject`, timestamps.
- **`Note`:** `deck` (ref `Deck`), `owner` (ref `User`), `title`, `content` (max 100k chars), `source` (`paste` | `upload`), `fileName`, `aiSummary` (`overview`, `mainConcepts[]`, `importantPoints[]`, `keyDefinitions[]`, `importantFacts[]`, `generatedAt`), timestamps.
- **`Flashcard`:** `owner`, `deck`, `note`, `question`, `answer`, timestamps.
- **`Quiz`:** `owner`, `deck`, `note`, `title`, `questions[{ question, options[4], correctIndex, explanation }]`, `totalQuestions`, `answers[]`, `score`, `submittedAt`, timestamps.

---

## API Endpoints

All routes except `/api/health`, `/api/auth/register`, and `/api/auth/login` require `Authorization: Bearer <token>`.

### Auth & Health
| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check (`{ status: "ok" }`) |
| `POST` | `/api/auth/register` | Register (`name`, `email`, `password` min 8 chars) |
| `POST` | `/api/auth/login` | Log in, returns `{ token, user }` |
| `GET` | `/api/auth/me` | Return current authenticated user |

### Decks & Notes
| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/decks` | List caller's decks (newest updated first) |
| `POST` | `/api/decks` | Create deck (`title`, `description?`, `subject?`) |
| `GET` | `/api/decks/:id` | Get deck and its notes |
| `PATCH` | `/api/decks/:id` | Update `title`, `description`, or `subject` |
| `DELETE` | `/api/decks/:id` | Delete deck + its notes, flashcards, and quizzes |
| `POST` | `/api/decks/:id/notes` | Add note via JSON paste OR multipart `file` (`.txt`, `.md`, `.pdf`, `.docx`, `.pptx`) |
| `PATCH` | `/api/decks/:id/notes/:noteId` | Update note `title` or `content` |
| `DELETE` | `/api/decks/:id/notes/:noteId` | Delete note + its flashcards and quizzes |

### AI & Quizzes
| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/ai/notes/:noteId/summary` | Generate or regenerate structured summary |
| `POST` | `/api/ai/notes/:noteId/flashcards` | Generate and safely replace flashcards |
| `GET` | `/api/ai/notes/:noteId/flashcards` | List saved flashcards for a note |
| `POST` | `/api/ai/notes/:noteId/quizzes` | Generate quiz (hides answers & explanations) |
| `POST` | `/api/quizzes/:quizId/submit` | Submit answers, score on backend, reveal results |
| `GET` | `/api/quizzes/history` | List caller's submitted quiz attempts |

---

## Authentication & Security

- Passwords hashed with `bcryptjs` (cost 12); `passwordHash` is excluded by default and stripped by `toJSON()`.
- Login returns the same generic error for unknown email or wrong password to prevent account enumeration.
- Every deck, note, flashcard, and quiz query is scoped to `owner: req.user._id` with `ObjectId` format checks.
- **Quiz integrity:** `Quiz.toPublicJSON()` omits `correctIndex` and `explanation` before submission. Scoring runs exclusively on the backend, and repeated submissions are blocked with `409`.
- **Upload safety:** `.txt`/`.md` limited to `1 MB` (NUL-byte & strict UTF-8 checks); `.pdf` limited to `10 MB` (extension, MIME type, and `%PDF-` magic header checks). `.docx`/`.pptx` are limited to `10 MB` and checked by extension, MIME type, ZIP signature and package content type, with limits on decompressed size and slide count. Legacy `.doc`/`.ppt` are not supported, and text in images, SmartArt, charts, speaker notes, headers and footers is not extracted. Files are processed in memory and binaries are not stored in MongoDB.
- **Secrets:** `GEMINI_API_KEY`, `MONGODB_URI`, and `JWT_SECRET` live only in `server/.env` (git-ignored) and are never sent to the frontend.

---

## Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md) for backup, Render and Vercel steps.

---

## Local Development Setup

### Prerequisites
- Node.js 20.19 or newer
- MongoDB Atlas cluster (ensure database user has `readWrite` on `ai-study-assistant` with the **Collection** field left blank)
- Google Gemini API key from Google AI Studio

### 1. Backend
```bash
cd server
npm install
cp .env.example .env   # Fill in MONGODB_URI, JWT_SECRET, GEMINI_API_KEY
npm run dev            # Runs on http://localhost:5000
```

### 2. Frontend
```bash
cd client
npm install
npm run dev            # Runs on http://localhost:5173 (proxies /api -> :5000)
```

### Environment Variables

**`server/.env`** (see [`server/.env.example`](server/.env.example)):
```env
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/ai-study-assistant
JWT_SECRET=your_jwt_secret
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_TIMEOUT_MS=30000
PORT=5000
CLIENT_ORIGIN=http://localhost:5173
```

**`client/.env`** (optional in local dev; required in production, see [`client/.env.example`](client/.env.example)):
```env
VITE_API_URL=https://your-backend-url.onrender.com
```

---

## Testing & Build

```bash
# Backend automated tests (Gemini is mocked; no API quota consumed)
cd server
npm test

# Frontend production build
cd client
npm run build
```

Latest verified results:
- Backend tests: **118 / 118 passing**
- Frontend tests (`cd client && npm test`): **11 / 11 passing**
- Frontend build: **succeeded** (`vite build`)
- Live smoke verification against MongoDB Atlas and `gemini-3.5-flash-lite`: summary, flashcards, quiz generation, quiz submission/scoring, and persistence verified.

---

## Deployment Instructions

*(Not deployed yet — use the configuration below when deploying.)*

### Backend on Render
1. Create a new **Web Service** connected to this repository.
2. Set **Root Directory** to `server`.
3. **Build Command:** `npm install`
4. **Start Command:** `npm start`
5. **Health Check Path:** `/api/health`
6. Set environment variables: `MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `CLIENT_ORIGIN=https://<your-vercel-domain>`.

### Frontend on Vercel
1. Import this repository and set **Root Directory** to `client`.
2. **Framework Preset:** Vite
3. **Build Command:** `npm run build`
4. **Output Directory:** `dist`
5. Set environment variable: `VITE_API_URL=https://<your-render-backend-url>`.
6. [`client/vercel.json`](client/vercel.json) handles SPA fallback rewrites so refreshing nested routes like `/decks/:deckId` works cleanly.

---

## Future Improvements

- Spaced-repetition scheduling (SM-2) for flashcard reviews and daily streak tracking updates.
- OCR support for scanned/image-only PDFs.
- Exporting summaries and flashcards to Markdown or Anki format.
- Retry with exponential backoff for transient Gemini `503` high-demand spikes.
- Rate limiting on `/api/auth/*` and `/api/ai/*` endpoints.

---

## Study Tracking

- **Streak:** consecutive days (in your browser's time zone, sent as `X-Timezone`) with at least one of: adding a note, generating a summary or flashcards, reviewing a card, or submitting a quiz. Activity is recorded from this version onward.
- **Daily goal:** number of card reviews and quizzes per day.
- **Regenerating flashcards** keeps bookmarks and review progress only for questions whose text is unchanged.

### Study API (all require a Bearer token)

| Method & path | Purpose |
| --- | --- |
| `GET /api/stats` | Dashboard and progress numbers |
| `PUT /api/stats/goal` | Set the daily goal |
| `GET /api/activity?type=&before=` | Paginated study activity |
| `GET /api/flashcards/due?deckId=` | Cards due for review, then new cards |
| `GET /api/flashcards/bookmarked?deckId=` | Bookmarked cards |
| `PATCH /api/flashcards/:id` | Bookmark or unbookmark |
| `POST /api/flashcards/:id/review` | Rate a card and reschedule it |
| `GET /api/quizzes/:quizId` | Results of a submitted quiz |

## Study Notes Generation

- The note is split at slide, page and heading boundaries into ordered parts. Every line goes into exactly one part.
- `POST /api/ai/notes/:noteId/materials/:mode` (`quick`, `detailed`, `exam`) generates **one part per request**; the app repeats it until `done`. Send `{ "restart": true }` to discard unfinished work.
- `GET /api/ai/notes/:noteId/materials` returns all three modes and any unfinished progress.
- A 100,000-character note needs about 13 requests per mode (more if parts are retried), which counts against your Gemini free-tier quota.
- Flashcards and quizzes still use the first 30,000 characters. Text inside images is not read.
