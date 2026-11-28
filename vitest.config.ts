import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      'server-only': path.resolve(__dirname, 'test/server-only.ts'),
    },
  },
  test: {
    // Databasetests delen één database; na elkaar draaien voorkomt dat ze elkaars rijen zien.
    fileParallelism: false,
  },
});
