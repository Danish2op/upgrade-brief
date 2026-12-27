// The API and the built page on one origin.

import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { createApi } from './app.ts';
import type { GitHubReader } from './github.ts';

export function serveSite(github?: GitHubReader): void {
  const port = Number(process.env.PORT) || 4173;
  const app = createApi(github);
  app.use('*', async (context, next) => {
    await next();
    context.header('x-content-type-options', 'nosniff');
    context.header('referrer-policy', 'strict-origin-when-cross-origin');
    context.header('content-security-policy', "frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
  });
  app.use('*', serveStatic({ root: './dist/client' }));
  serve({ fetch: app.fetch, port }, () => console.log(`Upgrade Brief on http://localhost:${port}`));
}
