import mongoose from 'mongoose';

export const ACTIVITY_TYPES = [
  'note_created',
  'summary_generated',
  'flashcards_generated',
  'flashcard_reviewed',
  'quiz_submitted',
];

const studyActivitySchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ACTIVITY_TYPES, required: true },
    // Deck and quiz are references only: history is kept when they are deleted.
    deck: { type: mongoose.Schema.Types.ObjectId, ref: 'Deck', default: null },
    quiz: { type: mongoose.Schema.Types.ObjectId, ref: 'Quiz', default: null },
    title: { type: String, default: '', maxlength: 200 },
    count: { type: Number, default: 1, min: 0 },
    score: { type: Number, default: null },
    total: { type: Number, default: null },
    // Reviews are grouped into 15-minute buckets so a study session is one entry.
    bucket: { type: Number, default: null },
    occurredAt: { type: Date, default: Date.now },
  },
  // Fail fast (instead of buffering) if the database is down: logging is best-effort.
  { bufferCommands: false }
);

studyActivitySchema.index({ owner: 1, occurredAt: -1 });

studyActivitySchema.methods.toJSON = function toJSON() {
  return {
    id: this._id.toString(),
    type: this.type,
    deckId: this.deck ? this.deck.toString() : null,
    quizId: this.quiz ? this.quiz.toString() : null,
    title: this.title,
    count: this.count,
    score: this.score,
    total: this.total,
    occurredAt: this.occurredAt,
  };
};

export const StudyActivity = mongoose.model('StudyActivity', studyActivitySchema);
