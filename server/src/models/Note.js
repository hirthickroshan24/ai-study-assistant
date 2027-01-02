import mongoose from 'mongoose';
import { MAX_NOTE_CHARS } from '../lib/noteText.js';

const definitionSchema = new mongoose.Schema(
  {
    term: { type: String, required: true, trim: true, maxlength: 120 },
    definition: { type: String, required: true, trim: true, maxlength: 600 },
  },
  { _id: false }
);

const aiSummarySchema = new mongoose.Schema(
  {
    overview: { type: String, required: true, trim: true, maxlength: 2000 },
    importantTopics: { type: [String], default: [] },
    mainConcepts: { type: [String], default: [] },
    importantPoints: { type: [String], default: [] },
    keyDefinitions: { type: [definitionSchema], default: [] },
    importantFacts: { type: [String], default: [] },
    generatedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const noteSchema = new mongoose.Schema(
  {
    deck: { type: mongoose.Schema.Types.ObjectId, ref: 'Deck', required: true, index: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    content: { type: String, required: true, maxlength: MAX_NOTE_CHARS },
    source: { type: String, enum: ['paste', 'upload'], default: 'paste' },
    fileName: { type: String, default: null },
    aiSummary: { type: aiSummarySchema, default: null },
    // Pages or slides in the uploaded file, including ones without readable text.
    sourcePages: { type: Number, default: null },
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
    aiSummary: this.aiSummary ?? null,
    createdAt: this.createdAt,
  };
};

export const Note = mongoose.model('Note', noteSchema);
