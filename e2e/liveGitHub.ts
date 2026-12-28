// Checks this app against GitHub as it is today: ranges, search, a missing repository, and a whole run over a long
// range. No AI account is used: the "model" is a script that reads every release and copies lines out of the notes, so
// this proves the reading, the step budget and the quote check on real notes, not how a real model does.
// Run by hand: it needs the network and about 25 of GitHub's 60 requests an hour.

import { McpToolSource } from '@tensorpass/aiconnect';
import type { ProviderSession, ToolCall } from '@tensorpass/aiconnect';
import assert from 'node:assert/strict';
import { releaseRangeSchema } from '../shared/contract.ts';
import { isTooShort, Notes } from '../src/brief/quote.ts';
import { runBrief } from '../src/brief/runBrief.ts';

const tools = new McpToolSource(process.argv[2] ?? 'http://localhost:4173/api/mcp', 'live-check', { announce: false });
const ask = async (name: string, args: Record<string, unknown>) => String(await tools.callTool(name, args));
const list = async (repo: string, from: string, to: string, track?: string) => {
  const text = await ask('list_releases', { repo, from, to, ...(track && { track }) });
  assert(!text.startsWith('Tool error'), `${repo}: ${text}`);
  const range = releaseRangeSchema.parse(JSON.parse(text));
  assert(range.releases.length > 0, `${repo}: no release found`);
  console.log(`${repo} ${from} to ${to}: ${range.releases.length} releases, ${range.releases[0]!.tag} to `
    + `${range.releases.at(-1)!.tag}, ${range.tracks.length} package(s). ${range.warnings.join(' ')}`);
  return range;
};

await list('colinhacks/zod', '3.25.0', '4.1.0');
await list('TanStack/query', '5.100.0', '5.108.0', '@tanstack/react-query');
const express = await list('expressjs/express', '4.21.0', '5.1.0');
assert(express.releases.length >= 9);
const long = await list('fastify/fastify', '4.0.0', '5.0.0');

const found = await ask('search_issues', { repo: 'expressjs/express', query: 'path-to-regexp wildcard' });
assert(JSON.parse(found).total > 0, found);
const missing = await ask('list_releases', { repo: 'expressjs/this-does-not-exist', from: '1.0.0', to: '2.0.0' });
assert.match(missing, /no public repository/);
console.log('Issue search and the missing repository answer as they should.');

// A line as GitHub's page draws it, which is what a model tends to copy: no emphasis, ticks, bullet or link target.
const drawn = (line: string) => line.replace(/!?\[([^\]]*)\]\([^)\s]*\)/g, '$1').replace(/\*\*|`/g, '')
  .replace(/^\s*(?:[*+-]|#+|>)\s+/, '').trim();
// Edits that change what a line says, so each must be refused. A word is left out only from the middle of a line: what
// is left after dropping the last one is still a true quote.
const edits: Record<string, (line: string) => string> = {
  'a changed number': (line) => line.replace(/\d+/, (digits) => String(Number(digits) + 1)),
  'a word left out': (line) => (line.split(' ').length > 3 ? line.split(' ').toSpliced(2, 1).join(' ') : line),
  'an added "not"': (line) => line.split(' ').toSpliced(2, 0, 'not').join(' '),
};

for (const range of [express, long]) {
  const notes = new Map<string, string>();
  const waiting = range.releases.map(({ tag }) => tag);
  const lines: { sourceId: string; quote: string }[] = [];
  let steps = 0;
  const session: ProviderSession = { providerId: 'script', model: 'script', chat: async () => {
    steps += 1;
    const next = waiting.splice(0, 8);
    const calls: Omit<ToolCall, 'id'>[] = next.map((tag) => ({ name: 'read_release', arguments: { tag } }));
    if (calls.length === 0) {
      for (const [id, text] of notes) {
        lines.push(...text.split(/\r?\n/).map(drawn).filter((line) => !isTooShort(line)
          && line.length <= 500).map((quote) => ({ sourceId: id, quote })));
      }
      const every = Math.max(1, Math.floor(lines.length / 25));
      calls.push({ name: 'submit_brief', arguments: { summary: 'Copied lines.', notChecked: [],
        findings: lines.filter((_line, index) => index % every === 0).slice(0, 25).map((line) => ({ ...line,
          title: 'A line', action: 'None.', impact: 'behavior', relevance: 'unlikely' })) } });
    }
    return { model: 'script', finishReason: 'toolCalls', message: { role: 'assistant', content: '',
      toolCalls: calls.map((call, index) => ({ ...call, id: `${steps}-${index}` })) } };
  } };
  const result = await runBrief({ session, tools, range, usage: '', signal: AbortSignal.timeout(60_000),
    onToolResult: (_call, text) => {
      const { id, text: part } = JSON.parse(text) as { id: string; text: string };
      notes.set(id, (notes.get(id) ?? '') + part);
    } });
  assert(result.status === 'done');
  const wrong = result.brief.findings.filter(({ check }) => !check.ok);
  assert.equal(wrong.length, 0, JSON.stringify(wrong[0]));
  assert.equal(result.coverage.opened, range.releases.length);
  console.log(`${range.repo}: a scripted run opened ${result.coverage.opened} of ${range.releases.length} releases and `
    + `read ${result.coverage.complete} in full in ${steps} steps; ${result.brief.findings.length} copied quotes accepted.`);

  const read = new Map([...notes].map(([id, text]) => [id, new Notes(text)]));
  const missed = lines.filter(({ sourceId, quote }) => !read.get(sourceId)!.find(quote));
  console.log(`  copied lines found: ${lines.length - missed.length} of ${lines.length}`, missed.slice(0, 5));
  assert(missed.length <= lines.length / 100, 'too many real lines were missed');
  for (const [name, edit] of Object.entries(edits)) {
    const edited = lines.map(({ sourceId, quote }) => ({ sourceId, quote, changed: edit(quote) }))
      .filter(({ quote, changed }) => changed !== quote);
    const accepted = edited.filter(({ sourceId, changed }) => read.get(sourceId)!.find(changed));
    console.log(`  ${name}: ${edited.length - accepted.length} of ${edited.length} refused`, accepted.slice(0, 3));
    assert(accepted.length <= edited.length / 100, `${name}: too many accepted`);
  }
}
process.exit(0);
