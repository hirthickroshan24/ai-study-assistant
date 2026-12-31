import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid email address'],
    },
    passwordHash: { type: String, required: true, select: false },
    streak: { type: Number, default: 0 },
    lastStudiedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Never leak the password hash in JSON responses.
userSchema.methods.toJSON = function toJSON() {
  return { id: this._id.toString(), name: this.name, email: this.email, streak: this.streak };
};

export const User = mongoose.model('User', userSchema);
