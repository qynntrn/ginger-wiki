// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import tailwindcss from '@tailwindcss/vite';
import remarkSources from './src/lib/remark-sources.mjs';

const rawBase = (process.env.BASE_PATH || '/').trim();
const base = rawBase === '/' ? '/' : `/${rawBase.replace(/^\/+|\/+$/g, '')}`;
const redirectBase = base === '/' ? '' : base;

export default defineConfig({
  site: process.env.SITE_URL || 'http://localhost:34300',
  base,
  // Fully static: content is read from content/ at build time (src/content.config.ts);
  // the CMS (Sveltia, public/admin/) commits to Git — no server runtime.
  output: 'static',
  integrations: [mdx()],
  markdown: {
    remarkPlugins: [remarkSources],
  },
  vite: {
    plugins: [tailwindcss()],
    build: {
      rollupOptions: {
        // zod (bundled by astro) has @__PURE__ comments Rollup can't place; it drops them harmlessly.
        onwarn(warning, warn) {
          if (warning.code === 'INVALID_ANNOTATION' && warning.id?.includes('node_modules')) return;
          warn(warning);
        },
      },
    },
  },
  // Legacy routes from the previous template → new template routes.
  redirects: {
    '/economy': `${redirectBase}/`,
    '/industry': `${redirectBase}/`,
    '/species': `${redirectBase}/explorer`,
    '/gallery': `${redirectBase}/`,
  },
});
