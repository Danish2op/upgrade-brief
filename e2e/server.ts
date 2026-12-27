// The production server for the browser tests, with GitHub's answers played so they stay the same.

import { GitHubReader } from '../server/github.ts';
import { serveSite } from '../server/site.ts';

const NOTES: Record<string, string> = {
  'v2.0.0': '## Breaking\n\n- The `parse()` method now **throws** on empty input.\n- Dropped support for Node 16.',
  'v1.1.0': '- `parseAll()` is deprecated in favor of `parse()`.',
  'cli@2.0.0': '',
};
const release = (tag: string) => ({ tag_name: tag, name: tag, body: NOTES[tag], published_at: '2026-05-01T00:00:00Z',
  prerelease: false, draft: false, html_url: `https://github.com/acme/parser/releases/tag/${encodeURIComponent(tag)}` });

const github = async (input: string | URL | Request) => {
  const { pathname } = new URL(String(input));
  const tag = decodeURIComponent(pathname.split('/releases/tags/')[1] ?? '');
  if (pathname === '/repos/acme/parser') {
    return Response.json({ private: false, full_name: 'acme/parser' });
  }
  if (pathname === '/repos/acme/parser/releases') {
    return Response.json(Object.keys(NOTES).map(release));
  }
  return tag in NOTES ? Response.json(release(tag)) : new Response('{}', { status: 404 });
};

serveSite(new GitHubReader({ fetch: github as typeof fetch }));
