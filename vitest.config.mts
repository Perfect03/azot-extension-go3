import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const setupFile = fileURLToPath(import.meta.resolve('azot/vitest'));

export default defineConfig({
  test: {
    setupFiles: [setupFile],
    alias: { eme: fileURLToPath(new URL('./test/eme.ts', import.meta.url)) },
  },
});
