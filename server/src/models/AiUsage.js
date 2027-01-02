import mongoose from 'mongoose';

// One counter per user per day, plus one for everybody. Old counters delete themselves.
const aiUsageSchema = new mongoose.Schema(
  {
    _id: { type: String },
    count: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false }
);

aiUsageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AiUsage = mongoose.model('AiUsage', aiUsageSchema);
