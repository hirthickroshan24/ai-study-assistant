import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';
import { checkEnv } from './lib/env.js';

const { errors, warnings } = checkEnv();
warnings.forEach((message) => console.warn(`Warning: ${message}`));
if (errors.length) {
  errors.forEach((message) => console.error(`Config error: ${message}`));
  console.error('Fix these in server/.env (see .env.example) and start again.');
  process.exit(1);
}

const PORT = process.env.PORT || 5000;

try {
  await connectDB();
} catch (err) {
  // Driver messages can quote the connection string, which holds the password.
  const reason = String(err.message).replace(/mongodb(\+srv)?:\/\/\S+/g, '[connection string]');
  console.error(`Could not connect to MongoDB: ${reason}`);
  process.exit(1);
}
mongoose.connection.on('disconnected', () => console.warn('MongoDB disconnected. Retrying...'));
mongoose.connection.on('reconnected', () => console.log('MongoDB reconnected.'));

createApp().listen(PORT, '0.0.0.0', () => console.log(`API listening on port ${PORT}`));
