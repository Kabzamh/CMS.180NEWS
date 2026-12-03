import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    exclude: ['**/*.mjs', '**/node_modules/**'],
    include: ['tests/**/*.test.ts'],
  },
});
