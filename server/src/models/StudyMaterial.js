import mongoose from 'mongoose';

const partSchema = new mongoose.Schema(
  { text: { type: String, required: true }, missing: { type: [String], default: [] } },
  { _id: false }
);

// Work in progress. The last finished result stays available until this one completes.
const draftSchema = new mongoose.Schema(
  {
    sourceHash: { type: String, required: true },
    version: { type: Number, default: 1 },
    parts: { type: [partSchema], default: [] },
  },
  { _id: false }
);

const studyMaterialSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    deck: { type: mongoose.Schema.Types.ObjectId, ref: 'Deck', required: true, index: true },
    note: { type: mongoose.Schema.Types.ObjectId, ref: 'Note', required: true },
    mode: { type: String, enum: ['quick', 'detailed', 'exam'], required: true },
    // Markdown for detailed and exam. The quick overview lives on Note.aiSummary.
    content: { type: String, default: '' },
    missing: { type: [String], default: [] },
    sourceHash: { type: String, default: '' },
    // The result replaced by the last regeneration, so it is never lost by one click.
    previousContent: { type: String, default: '' },
    previousGeneratedAt: { type: Date, default: null },
    generatedAt: { type: Date, default: null },
    draft: { type: draftSchema, default: null },
  },
  // optimisticConcurrency stops two tabs from saving the same part twice.
  { timestamps: true, optimisticConcurrency: true }
);

studyMaterialSchema.index({ note: 1, mode: 1 }, { unique: true });

export const StudyMaterial = mongoose.model('StudyMaterial', studyMaterialSchema);
