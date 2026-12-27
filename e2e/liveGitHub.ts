// Asks a running server for real releases. Run by hand: it needs the network and uses GitHub's hourly limit.
import { McpToolSource } from '@tensorpass/aiconnect';

const tools = new McpToolSource(process.argv[2] ?? 'http://localhost:4173/api/mcp', 'live-check', { announce: false });
const ask = async (name: string, args: Record<string, unknown>) => {
  const text = await tools.callTool(name, args);
  try { return JSON.parse(String(text)); } catch { return text; }
};
const ranges = [
  ['colinhacks/zod', '3.25.0', '4.1.0'],
  ['vitejs/vite', '7.0.0', '8.0.0'],
  ['TanStack/query', '5.100.0', '5.108.0', '@tanstack/react-query'],
  ['expressjs/express', '4.21.0', '5.1.0'],
];
for (const [repo, from, to, track] of ranges) {
  const range = await ask('list_releases', { repo, from, to, ...(track && { track }) });
  console.log(repo, typeof range === 'string' ? range : {
    releases: range.releases.length, newest: range.releases[0]?.tag, oldest: range.releases.at(-1)?.tag,
    characters: range.releases.reduce((sum: number, item: { characters: number }) => sum + item.characters, 0),
    tracks: range.tracks.length, warnings: range.warnings });
}
const notes = await ask('read_release', { repo: 'expressjs/express', tag: 'v5.0.0' });
console.log('read_release', notes.id, `${notes.part}/${notes.parts}`, notes.text?.slice(0, 80));
const found = await ask('search_issues', { repo: 'expressjs/express', query: 'path-to-regexp wildcard' });
console.log('search_issues', found.total ?? found);
console.log('missing', await ask('list_releases', { repo: 'Danish2op/does-not-exist-xyz', from: '1.0.0', to: '2.0.0' }));
process.exit(0);
