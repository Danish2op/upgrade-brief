import { expect, it } from 'vitest';
import { loadReleases, repoFrom } from './releases.ts';

it.each([
  ['colinhacks/zod', 'colinhacks/zod'],
  [' https://github.com/colinhacks/zod/releases?page=2 ', 'colinhacks/zod'],
  ['github.com/vuejs/core.git', 'vuejs/core'],
  ['zod', null],
  ['https://gitlab.com/a/b', null],
  ['a/..', null],
])('reads the repository out of "%s"', (input, repo) => {
  expect(repoFrom(input)).toBe(repo);
});

it('gives the words of a tool error without its prefix, and refuses an answer of another shape', async () => {
  const load = (answer: string) => loadReleases({ listTools: async () => [], callTool: async () => answer },
    { repo: 'a/b', from: '1.0.0', to: '2.0.0' }, new AbortController().signal);
  await expect(load('Tool error: No such repository.')).rejects.toThrow(/^No such repository\.$/);
  await expect(load('{}')).rejects.toThrow();
});
