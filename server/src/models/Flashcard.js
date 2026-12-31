import mongoose from 'mongoose';

const flashcardSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    deck: { type: mongoose.Schema.Types.ObjectId, ref: 'Deck', required: true, index: true },
    note: { type: mongoose.Schema.Types.ObjectId, ref: 'Note', required: true, index: true },
    question: { type: String, required: true, trim: true, maxlength: 500 },
    answer: { type: String, required: true, trim: true, maxlength: 1000 },
    bookmarked: { type: Boolean, default: false },
    // Spaced repetition state. A card with no dueAt has never been reviewed.
    ease: { type: Number, default: 2.5 },
    intervalDays: { type: Number, default: 0 },
    repetitions: { type: Number, default: 0 },
    lapses: { type: Number, default: 0 },
    dueAt: { type: Date, default: null },
    lastReviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

flashcardSchema.methods.toJSON = function toJSON() {
  return {
    id: this._id.toString(),
    deckId: this.deck.toString(),
    noteId: this.note.toString(),
    question: this.question,
    answer: this.answer,
    bookmarked: Boolean(this.bookmarked),
    intervalDays: this.intervalDays ?? 0,
    repetitions: this.repetitions ?? 0,
    dueAt: this.dueAt ?? null,
    lastReviewedAt: this.lastReviewedAt ?? null,
    createdAt: this.createdAt,
  };
};

export const Flashcard = mongoose.model('Flashcard', flashcardSchema);
