import mongoose from 'mongoose';

/**
 * Connects to MongoDB using MONGODB_URI.
 * Throws if the variable is missing so misconfiguration fails fast at startup.
 */
export async function connectDB(uri = process.env.MONGODB_URI) {
  if (!uri) {
    throw new Error('MONGODB_URI is not set. Add it to server/.env (see .env.example).');
  }
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);
  // The database name shows that the expected data is in use (it is not a secret).
  console.log(`MongoDB connected: ${mongoose.connection.host}, database "${mongoose.connection.name}"`);
  return mongoose.connection;
}
