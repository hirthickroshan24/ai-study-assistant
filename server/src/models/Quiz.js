import mongoose from 'mongoose';

const quizQuestionSchema = new mongoose.Schema(
  {
    question: { type: String, required: true, trim: true, maxlength: 600 },
    options: {
      type: [String],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length === 4,
        message: 'Each quiz question must have exactly 4 options',
      },
    },
    correctIndex: { type: Number, required: true, min: 0, max: 3 },
    explanation: { type: String, required: true, trim: true, maxlength: 1000 },
  },
  { _id: false }
);

const quizSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    deck: { type: mongoose.Schema.Types.ObjectId, ref: 'Deck', required: true, index: true },
    note: { type: mongoose.Schema.Types.ObjectId, ref: 'Note', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    questions: { type: [quizQuestionSchema], required: true },
    totalQuestions: { type: Number, required: true, min: 1 },
    answers: { type: [Number], default: null },
    score: { type: Number, default: null },
    submittedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

/**
 * Public quiz shape sent BEFORE submission.
 * Never exposes correctIndex or explanation.
 */
quizSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: this._id.toString(),
    deckId: this.deck.toString(),
    noteId: this.note.toString(),
    title: this.title,
    totalQuestions: this.totalQuestions,
    submittedAt: this.submittedAt,
    createdAt: this.createdAt,
    questions: this.questions.map((q, index) => ({
      index,
      question: q.question,
      options: q.options,
    })),
  };
};

/**
 * Result quiz shape sent ONLY AFTER submission.
 * Includes correctIndex, explanation, user answer, and per-question correctness.
 */
quizSchema.methods.toResultJSON = function toResultJSON() {
  const answers = Array.isArray(this.answers) ? this.answers : [];
  return {
    id: this._id.toString(),
    deckId: this.deck.toString(),
    noteId: this.note.toString(),
    title: this.title,
    score: this.score,
    totalQuestions: this.totalQuestions,
    percentage: this.totalQuestions > 0 ? Math.round((this.score / this.totalQuestions) * 100) : 0,
    submittedAt: this.submittedAt,
    createdAt: this.createdAt,
    questions: this.questions.map((q, index) => {
      const selectedIndex = Number.isInteger(answers[index]) ? answers[index] : null;
      return {
        index,
        question: q.question,
        options: q.options,
        selectedIndex,
        correctIndex: q.correctIndex,
        isCorrect: selectedIndex === q.correctIndex,
        explanation: q.explanation,
      };
    }),
  };
};

export const Quiz = mongoose.model('Quiz', quizSchema);
