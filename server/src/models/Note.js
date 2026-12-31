import mongoose from 'mongoose';
import { MAX_NOTE_CHARS } from '../lib/noteText.js';

const noteSchema = new mongoose.Schema(
  {
    deck: { type: mongoose.Schema.Types.ObjectId, ref: 'Deck', required: true, index: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    content: { type: String, required: true, maxlength: MAX_NOTE_CHARS },
    source: { type: String, enum: ['paste', 'upload'], default: 'paste' },
    fileName: { type: String, default: null },
  },
  { timestamps: true }
);

noteSchema.methods.toJSON = function toJSON() {
  return {
    id: this._id.toString(),
    deckId: this.deck.toString(),
    title: this.title,
    content: this.content,
    source: this.source,
    fileName: this.fileName,
    createdAt: this.createdAt,
  };
};

export const Note = mongoose.model('Note', noteSchema);
