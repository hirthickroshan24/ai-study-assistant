# AI Study Assistant

A free, full-stack study tool. Paste your notes, and an AI generates a summary and flashcards. Review cards with spaced repetition and track your progress.

> Status: work in progress. Milestones 1 (server, database, auth) and 2 (decks and notes API) are done; the React frontend is next.

## Tech stack

- **Backend:** Node.js, Express, Mongoose (MongoDB Atlas free tier)
- **Auth:** bcrypt password hashing and JWT sessions
- **AI (planned):** Google Gemini free tier
- **Tests:** Node's built-in test runner

## Getting started

### Prerequisites

- Node.js 20 or newer
- A free MongoDB Atlas cluster and its connection string

### Server setup

```bash
cd server
npm install
cp .env.example .env   # then fill in MONGODB_URI and JWT_SECRET
npm run dev            # starts the API on http://localhost:5000
```

### Running tests

```bash
cd server
npm test
```

### API endpoints (so far)

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/health` | Health check |
| POST | `/api/auth/register` | Create an account. Body: `name`, `email`, `password` (min 8 characters) |
| POST | `/api/auth/login` | Log in. Body: `email`, `password`. Returns a JWT |
| GET | `/api/auth/me` | Current user. Requires `Authorization: Bearer <token>` |
| GET | `/api/decks` | List your decks, newest first. Requires a token |
| POST | `/api/decks` | Create a deck. Body: `title` (required), `description` |
| GET | `/api/decks/:id` | A deck and its notes |
| DELETE | `/api/decks/:id` | Delete a deck and its notes |
| POST | `/api/decks/:id/notes` | Add a note. Either JSON `{ title?, content }` (paste) or multipart form with a `file` field (`.txt` or `.md`, 1 MB max) |
| DELETE | `/api/decks/:id/notes/:noteId` | Delete one note |

Notes hold up to 100,000 characters. Only plain text is stored: uploads are read as UTF-8, and binary files, PDFs and Word files are rejected.

## Project layout

```
server/
  src/
    app.js            Express app factory
    index.js          Entry point: connects to the database and starts the server
    config/db.js      MongoDB connection
    models/User.js    User schema
    middleware/auth.js  JWT signing and the requireAuth guard
    routes/auth.js    Register, login, and me endpoints
    routes/decks.js   Deck and note endpoints
    lib/noteText.js   Validation and text extraction for notes and uploads
    models/Deck.js, models/Note.js  Deck and note schemas
  test/               Automated tests
```

## Security notes

- Secrets live in `server/.env`, which is git-ignored. Only `.env.example` is committed.
- Passwords are hashed with bcrypt and never returned by the API.
- Login errors don't reveal whether an email is registered.
