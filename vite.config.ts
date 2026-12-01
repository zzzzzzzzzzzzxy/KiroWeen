import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.NJ_BASE || '/',
});
