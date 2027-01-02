import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// On Vercel the site and the API are on different addresses, so a build without one is broken.
if (process.env.VERCEL && !/^https:\/\/[^/]+\/?$/.test(process.env.VITE_API_URL ?? '')) {
  throw new Error('Set VITE_API_URL to the backend address, like https://your-api.onrender.com');
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      // Forward /api requests to the Express backend during development.
      '/api': 'http://localhost:5000',
    },
  },
});
