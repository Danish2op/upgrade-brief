import { getRequestListener } from '@hono/node-server';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import type { Plugin } from 'vite';

// Serves the same API as production from the dev server, so the page and its tools share an origin in both.
function api(): Plugin {
  return {
    name: 'upgrade-brief-api',
    async configureServer(server) {
      const { createApi } = await import('./server/app.ts');
      const listener = getRequestListener(createApi().fetch);
      server.middlewares.use((request, response, next) => {
        if (request.url?.startsWith('/api/')) {
          void listener(request, response);
        } else {
          next();
        }
      });
    },
  };
}

export default defineConfig(({ mode, isSsrBuild }) => {
  // Vite gives the page only VITE_ variables. The server reads this one from its own environment.
  process.env.GITHUB_TOKEN ??= loadEnv(mode, process.cwd(), 'GITHUB_').GITHUB_TOKEN ?? '';
  return {
    plugins: [react(), api()],
    build: isSsrBuild
      ? { target: 'node22' }
      : { outDir: 'dist/client', rolldownOptions: { input: ['index.html', 'callback.html'] } },
    test: { include: ['{shared,server,src}/**/*.test.{ts,tsx}'] },
  };
});
