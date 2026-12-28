// The MCP server as the page meets it: AI Connect's McpToolSource calls the API's own handler, and only GitHub is
// played. A played answer proves how this server reads GitHub's shapes, not that GitHub still sends them.

import { isToolError, McpToolSource } from '@tensorpass/aiconnect';
import { describe, expect, it, vi } from 'vitest';
import type { Context } from 'hono';
import { clientAddress, createApi } from './app.ts';
import { GitHubReader, plainSearchWords } from './github.ts';

const MCP_URL = 'http://localhost/api/mcp';

type Route = (url: URL) => Response | Promise<Response>;
const release = (tag: string, body: string) => ({ tag_name: tag, name: null, body, published_at: null, draft: false,
  prerelease: false, html_url: `https://github.com/a/b/releases/tag/${tag}` });
const issue = { number: 7, title: 'Crash', state: 'open', html_url: 'https://github.com/a/b/issues/7', body: null,
  repository_url: 'https://api.github.com/repos/a/b' };

function setup(routes: Record<string, Route>, token?: string) {
  const github = vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.pathname === '/repos/a/b' && !routes['/repos/a/b']) {
      return Response.json({ private: false, full_name: 'a/b' });
    }
    return routes[url.pathname]?.(url) ?? new Response('{}', { status: 404 });
  });
  const api = createApi(new GitHubReader({ fetch: github as typeof fetch, token }), () => 'test');
  const tools = new McpToolSource(MCP_URL, 'test', {
    fetch: async (url, init) => api.fetch(new Request(url, init)), announce: false,
  });
  const call = async (name: string, args: Record<string, unknown>) => String(await tools.callTool(name, args));
  return { api, github, tools, call };
}

describe('the MCP server', () => {
  it('offers four tools, each marked as only reading', async () => {
    const listed = await setup({}).tools.listTools();
    expect(listed.map(({ name }) => name)).toEqual(['list_releases', 'read_release', 'search_issues', 'read_issue']);
    expect(listed.every(({ annotations }) => annotations?.readOnlyHint === true)).toBe(true);
  });

  it('reads every page of releases and asks GitHub once for the same list', async () => {
    const page = (from: number, count: number) => (
      Array.from({ length: count }, (_, index) => release(`v1.0.${from + index}`, 'x')));
    const { call, github } = setup({ '/repos/a/b/releases': (url) => (
      Response.json(url.searchParams.get('page') === '1' ? page(100, 100) : page(0, 100).slice(0, 50))) });
    const query = { repo: 'a/b', from: '1.0.0', to: '1.0.199' };
    expect(JSON.parse(await call('list_releases', query)).releases).toHaveLength(149);
    await call('list_releases', query);
    expect(github).toHaveBeenCalledTimes(3);
  });

  it('reads the notes of a listed release without asking GitHub again', async () => {
    const { call, github } = setup({ '/repos/a/b/releases': () => Response.json([release('v1.1.0', 'the notes')]) });
    await call('list_releases', { repo: 'a/b', from: '1.0.0', to: '1.1.0' });
    const asked = github.mock.calls.length;
    expect(JSON.parse(await call('read_release', { repo: 'a/b', tag: 'v1.1.0' })).text).toBe('the notes');
    expect(github).toHaveBeenCalledTimes(asked);
  });

  it('gives long notes in parts and refuses a part that does not exist', async () => {
    const { call } = setup({ '/repos/a/b/releases/tags/v2.0.0': () => (
      Response.json(release('v2.0.0', 'word '.repeat(4_000)))) });
    const second = JSON.parse(await call('read_release', { repo: 'a/b', tag: 'v2.0.0', part: 2 }));
    expect(second).toMatchObject({ id: 'release:v2.0.0', part: 2, parts: 2 });
    expect(await call('read_release', { repo: 'a/b', tag: 'v2.0.0', part: 3 })).toMatch(/part 3 does not exist/);
  });

  it('reads a tag that holds a slash as one path segment', async () => {
    const { call, github } = setup({ '/repos/a/b/releases/tags/%40scope%2Fx%401.0.0': () => (
      Response.json(release('@scope/x@1.0.0', 'notes'))) });
    expect(JSON.parse(await call('read_release', { repo: 'a/b', tag: '@scope/x@1.0.0' })).text).toBe('notes');
    expect(github).toHaveBeenCalledTimes(2);
  });

  it('reads an issue without a description', async () => {
    const { call } = setup({ '/repos/a/b/issues/7': () => Response.json(issue) });
    expect(JSON.parse(await call('read_issue', { repo: 'a/b', number: 7 }))).toMatchObject({ id: 'issue:7' });
  });

  it.each(['../user', 'a/..', 'a', 'a/b/c', 'a b/c', 'a/b?x=1'])('refuses the repository %s before any request',
    async (repo) => {
      const { call, github } = setup({});
      expect(isToolError(await call('read_issue', { repo, number: 1 }))).toBe(true);
      expect(github).not.toHaveBeenCalled();
    });

  it('serves nothing of a private repository the server token can see', async () => {
    const { call, github } = setup({
      '/repos/a/b': () => Response.json({ private: true, full_name: 'a/b' }),
      '/repos/a/b/releases': () => Response.json([release('v1.0.0', 'secret')]),
    }, 'token');
    expect(await call('list_releases', { repo: 'a/b', from: '0.1.0', to: '1.0.0' }))
      .toBe('Tool error: GitHub has no public repository a/b.');
    expect(github).toHaveBeenCalledTimes(1);
  });

  it('keeps a search inside its repository', async () => {
    expect(plainSearchWords('crash repo:x/y "label:bug" org:z (parse)')).toBe('crash repo x/y label bug org z parse');
    expect(plainSearchWords('TypeError: x is not a function')).toBe('TypeError x is not a function');
    expect(plainSearchWords('a OR b -c')).toBe('a or b c');
    const other = { ...issue, repository_url: 'https://api.github.com/repos/x/y' };
    const own = { ...issue, repository_url: 'https://api.github.com/repos/a/b' };
    const { call, github } = setup({ '/search/issues': () => Response.json({ total_count: 2, items: [other, own] }) });
    const found = JSON.parse(await call('search_issues', { repo: 'a/b', query: 'crash repo:x/y' }));
    expect(found.issues).toHaveLength(1);
    expect(new URL(String(github.mock.calls[1]![0])).searchParams.get('q')).toBe('repo:a/b is:issue crash repo x/y');
  });

  it('finds the issues of a renamed repository under its new name', async () => {
    const moved = { ...issue, repository_url: 'https://api.github.com/repos/new/name' };
    const { call, github } = setup({
      '/repos/a/b': () => Response.json({ private: false, full_name: 'new/name' }),
      '/search/issues': () => Response.json({ total_count: 1, items: [moved] }) });
    expect(JSON.parse(await call('search_issues', { repo: 'a/b', query: 'crash' })).issues).toHaveLength(1);
    expect(String(github.mock.calls[1]![0])).toContain(encodeURIComponent('repo:new/name'));
  });

  it('words a missing repository, a used up limit, a dead network and an unknown answer apart', async () => {
    const query = { repo: 'a/b', from: '1.0.0', to: '2.0.0' };
    const failing = (route: Route) => setup({ '/repos/a/b': route }).call('list_releases', query);
    expect(await failing(() => new Response('{}', { status: 404 }))).toMatch(/no public repository a\/b/);
    expect(await failing(() => new Response('{}', { status: 403,
      headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1767225600' } }))).toMatch(/resets at 00:00 UTC/);
    expect(await failing(() => { throw new TypeError('fetch failed'); })).toMatch(/could not be reached/);
    expect(await failing(() => Response.json({ hello: 1 }))).toMatch(/cannot read/);
  });

  it('asks again after a failure', async () => {
    let calls = 0;
    const { call } = setup({ '/repos/a/b/issues/7': () => {
      calls += 1;
      return calls === 1 ? new Response('{}', { status: 502 }) : Response.json(issue);
    } });
    expect(isToolError(await call('read_issue', { repo: 'a/b', number: 7 }))).toBe(true);
    expect(isToolError(await call('read_issue', { repo: 'a/b', number: 7 }))).toBe(false);
  });

  it('answers GET with 405, a large body with 413 and a client past its limit with 429', async () => {
    const { api } = setup({});
    const post = (body: string) => api.request('/api/mcp', { method: 'POST', body,
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' } });
    expect((await api.request('/api/mcp')).status).toBe(405);
    expect((await post(`{"x":"${'x'.repeat(20_000)}"}`)).status).toBe(413);
    // Two requests were made above.
    const statuses = await Promise.all(Array.from({ length: 119 }, async () => (await post('{}')).status));
    expect(statuses.filter((status) => status === 429)).toHaveLength(1);
    expect(statuses.at(-1)).toBe(429);
  });

  it('serves no issue that moved to another repository, which may be private', async () => {
    const { call } = setup({ '/repos/a/b/issues/7': () => Response.json({ ...issue, body: 'PRIVATE',
      repository_url: 'https://api.github.com/repos/a/private' }) });
    expect(await call('read_issue', { repo: 'a/b', number: 7 })).toBe('Tool error: GitHub has no public issue #7 of a/b.');
  });

  it('says beside the text that a release has no notes, never as its notes', async () => {
    const { call } = setup({ '/repos/a/b/releases/tags/v1.1.0': () => Response.json(release('v1.1.0', ' ')) });
    expect(JSON.parse(await call('read_release', { repo: 'a/b', tag: 'v1.1.0' })))
      .toMatchObject({ text: '', parts: 1, note: 'This source has no text.' });
  });

  // A slow model reads for longer than the list stays fresh.
  it('still serves the listed notes of a long run without asking GitHub again', async () => {
    let now = 0;
    const github = vi.fn(async (input: string | URL | Request) => Response.json(String(input).includes('/releases')
      ? [release('v1.1.0', 'the notes')] : { private: false, full_name: 'a/b' }));
    const reader = new GitHubReader({ fetch: github as typeof fetch, now: () => now });
    await reader.releases('a/b');
    now = 20 * 60_000;
    expect((await reader.release('a/b', 'v1.1.0')).body).toBe('the notes');
    expect(github.mock.calls.filter(([url]) => String(url).includes('/tags/'))).toHaveLength(0);
  });

  it('counts visitors by the header the site\'s own proxy sets, when it is told which', () => {
    const headers = { 'x-real-ip': '203.0.113.7' };
    const read = (name?: string) => {
      const context = { req: { header: (asked: string) => headers[asked as 'x-real-ip'] } } as unknown as Context;
      return clientAddress(name, () => 'socket')(context);
    };
    expect(read('x-real-ip')).toBe('203.0.113.7');
    expect(read()).toBe('socket');
    expect(read('fly-client-ip')).toBe('socket');
  });
});
