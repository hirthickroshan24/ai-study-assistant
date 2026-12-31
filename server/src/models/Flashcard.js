import mongoose from 'mongoose';

const flashcardSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    deck: { type: mongoose.Schema.Types.ObjectId, ref: 'Deck', required: true, index: true },
    note: { type: mongoose.Schema.Types.ObjectId, ref: 'Note', required: true, index: true },
    question: { type: String, required: true, trim: true, maxlength: 500 },
    answer: { type: String, required: true, trim: true, maxlength: 1000 },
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
    createdAt: this.createdAt,
  };
};

export const Flashcard = mongoose.model('Flashcard', flashcardSchema);
