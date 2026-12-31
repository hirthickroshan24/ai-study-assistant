import mongoose from 'mongoose';

const deckSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    subject: { type: String, trim: true, maxlength: 80, default: '' },
  },
  { timestamps: true }
);

deckSchema.methods.toJSON = function toJSON() {
  return {
    id: this._id.toString(),
    title: this.title,
    description: this.description,
    subject: this.subject,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const Deck = mongoose.model('Deck', deckSchema);
