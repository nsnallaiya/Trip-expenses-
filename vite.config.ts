import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base './' allows seamless deployment to any GitHub Pages repository URL
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
