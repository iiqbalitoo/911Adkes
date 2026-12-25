import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'static',
  build: {
    format: 'directory',
  },
  publicDir: './public',
  // Toolbar dev Astro dimatikan supaya preview review bersih
  // (pill melayang di bawah; tidak pernah ikut build produksi).
  devToolbar: { enabled: false },
});