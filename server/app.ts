// The API as one Hono app, which the Vite dev server and the production server both mount.

import { getConnInfo } from '@hono/node-server/conninfo';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { GitHubReader } from './github.ts';
import { handleMcp } from './mcp.ts';
import { createRateLimit } from './rateLimit.ts';

const REQUESTS_A_MINUTE = 120;

// The address of the socket. A forwarded header is not read, since a client can write anything in it; behind a proxy,
// read the one header that proxy overwrites.
const socketAddress = (context: Context) => getConnInfo(context).remote.address ?? 'unknown';

export function createApi(
  github = new GitHubReader({ token: process.env.GITHUB_TOKEN || undefined }),
  addressOf: (context: Context) => string = socketAddress,
): Hono {
  const secondsToWait = createRateLimit(REQUESTS_A_MINUTE);
  const app = new Hono();
  app.all('/api/mcp', (context) => {
    const wait = secondsToWait(addressOf(context));
    if (wait > 0) {
      return context.json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Too many requests.' } }, 429,
        { 'retry-after': String(wait) });
    }
    return handleMcp(context.req.raw, github);
  });
  return app;
}
