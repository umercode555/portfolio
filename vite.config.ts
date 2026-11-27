import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Injects the deployed site URL (Netlify provides URL at build time) into meta tags.
function siteUrl(): Plugin {
  return {
    name: 'site-url',
    transformIndexHtml(html) {
      const url = (process.env.URL || process.env.DEPLOY_PRIME_URL || '').replace(/\/$/, '');
      return html.replaceAll('__SITE_URL__', url);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), siteUrl()],
  server: { proxy: { '/api': 'http://localhost:8888' } },
  build: { target: 'es2020', sourcemap: false },
});
