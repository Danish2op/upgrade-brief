// The site's MCP server at /api/mcp: four tools that only read public GitHub data. It is stateless, so each POST gets
// its own server and transport. The page calls it for the release list, and the model calls it through the page.
// Anyone can call this address without the page, so the limits and checks live here.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  WebStandardStreamableHTTPServerTransport,
} from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { partSchema, repoSchema, tagSchema, versionSchema } from '../shared/contract.ts';
import type { SourceText } from '../shared/contract.ts';
import { GitHubError } from './github.ts';
import type { GitHubReader } from './github.ts';
import { InvalidRangeError, selectRange, splitParts } from './releases.ts';

const MAX_BODY_BYTES = 16_384;
const READ_ONLY = { readOnlyHint: true, openWorldHint: true };

const result = (text: string, isError = false) => ({ content: [{ type: 'text' as const, text }], isError });

// The tool's value as JSON, or words the model and the visitor can act on. An unexpected error keeps its details in
// the server's log.
async function answer(work: () => Promise<unknown>) {
  try {
    return result(JSON.stringify(await work()));
  } catch (error) {
    if (error instanceof GitHubError || error instanceof InvalidRangeError) {
      return result(error.message, true);
    }
    console.error(error);
    return result('The server failed to read this from GitHub.', true);
  }
}

function sourcePart(source: Pick<SourceText, 'id' | 'title' | 'url'>, body: string | null, part: number): SourceText {
  const parts = splitParts(body?.trim() ?? '');
  const text = parts[part - 1];
  if (text === undefined) {
    throw new GitHubError(`${source.id} has ${parts.length} part(s), so part ${part} does not exist.`);
  }
  // Said beside the text, not in it, so that nothing can quote it as the source's own words.
  return { ...source, part, parts: parts.length, text, ...(!text && { note: 'This source has no text.' }) };
}

export function createMcpServer(github: GitHubReader): McpServer {
  const server = new McpServer({ name: 'upgrade-brief', version: '0.1.0' });
  const repo = repoSchema.describe('A public GitHub repository, as owner/name.');

  server.registerTool('list_releases', {
    title: 'List the releases between two versions',
    description: 'Lists every GitHub release after `from`, up to and including `to`, newest first, with the length of '
      + 'its notes. `track` picks one package of a repository that releases several.',
    inputSchema: { repo, from: versionSchema, to: versionSchema, track: z.string().max(100).optional() },
    annotations: READ_ONLY,
  }, (query) => answer(async () => {
    const { releases, listCut } = await github.releases(query.repo);
    return selectRange(releases, query, listCut);
  }));

  server.registerTool('read_release', {
    title: 'Read the notes of a release',
    description: 'Gives the notes of one release by its tag. Long notes come in parts: `parts` says how many.',
    inputSchema: { repo, tag: tagSchema, part: partSchema.default(1) },
    annotations: READ_ONLY,
  }, ({ repo: name, tag, part }) => answer(async () => {
    const release = await github.release(name, tag);
    const title = release.name?.trim() || release.tag_name;
    return sourcePart({ id: `release:${release.tag_name}`, title, url: release.html_url }, release.body, part);
  }));

  server.registerTool('search_issues', {
    title: 'Search the issues',
    description: 'Finds up to 10 issues of the repository by plain words, such as an error message or an API name.',
    inputSchema: { repo, query: z.string().trim().min(2).max(120) },
    annotations: READ_ONLY,
  }, ({ repo: name, query }) => answer(async () => {
    const { total, items } = await github.searchIssues(name, query);
    return { total, issues: items.map(({ number, title, state, html_url: url }) => ({ number, title, state, url })) };
  }));

  server.registerTool('read_issue', {
    title: 'Read an issue or a pull request',
    description: 'Gives the description of one issue or pull request by its number, without its comments.',
    inputSchema: { repo, number: z.number().int().positive(), part: partSchema.default(1) },
    annotations: READ_ONLY,
  }, ({ repo: name, number, part }) => answer(async () => {
    const issue = await github.issue(name, number);
    const title = `#${number} ${issue.title} (${issue.state})`;
    return sourcePart({ id: `issue:${number}`, title, url: issue.html_url }, issue.body, part);
  }));
  return server;
}

export async function handleMcp(request: Request, github: GitHubReader): Promise<Response> {
  // A stateless server opens no stream for GET and keeps no session for DELETE to end.
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405, headers: { allow: 'POST' } });
  }
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    maxRequestBodySize: MAX_BODY_BYTES,
  });
  await createMcpServer(github).connect(transport);
  return transport.handleRequest(request);
}
