import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const pacotes = (nome: string) => fileURLToPath(new URL(`../../packages/${nome}/src/index.ts`, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@ilook/shared': pacotes('shared'),
      '@ilook/ui': pacotes('ui'),
    },
  },
  // Permite ler os pacotes compartilhados que ficam fora desta pasta.
  server: { fs: { allow: ['../..'] } },
});
