import { expect, it } from 'vitest';
import type { ReleaseRange } from '../../shared/contract.ts';
import type { CheckedFinding } from './briefTools.ts';
import { briefMarkdown } from './markdown.ts';

const range: ReleaseRange = { repo: 'a/b', track: '', from: '1.0.0', to: '2.0.0', releases: [], tracks: [], warnings: [] };
const coverage = { releases: 3, opened: 2, complete: 1, unread: ['v1.1.0', 'v1.2.0'] };
const finding: CheckedFinding = { title: 'Change', impact: 'breaking', relevance: 'unlikely', action: 'Check `x`.',
  sourceId: 'release:v2.0.0', quote: 'The words\nof the note', check: { ok: true, title: 'v2.0.0', url: 'https://github.com/a/b', context: [] } };
const markdownOf = (extra: Partial<CheckedFinding>) => (
  briefMarkdown({ summary: 'Sum.', findings: [{ ...finding, ...extra }], notChecked: ['Issues'] }, range, coverage));

it('carries the source, the coverage and what was not checked', () => {
  const text = markdownOf({});
  expect(text).toContain('> The words of the note\n\nSource: [v2.0.0](https://github.com/a/b)');
  expect(text).toContain('Release notes read in full: 1 of 3.');
  expect(text).toContain("Model's advice, not checked: Check `x`.");
  expect(text).toContain('- Issues');
});

it('says when a quote was not verified', () => {
  expect(markdownOf({ check: { ok: false, reason: 'never opened' } })).toContain('**Quote not verified**');
});

it('draws no link, image or HTML the model wrote', () => {
  const text = markdownOf({ title: '![x] (https://evil.example/?d=1)', action: '[click] (https://evil.example) <img src=x>' });
  expect(text).toContain('!\\[x\\] (`https://evil.example/?d=1`)');
  expect(text).toContain('\\[click\\] (`https://evil.example`) \\<img src=x\\>');
});

it('names nobody and links no issue when pasted into GitHub', () => {
  const text = markdownOf({ title: 'Thanks @someone in #12', action: 'Use `@scope/x` or @scope/y, not a@b.example.' });
  expect(text).toContain('### Thanks `@someone` in `#12`');
  expect(text).toContain('Use `@scope/x` or `@scope/y`, not `a@b.example`.');
});

it('lists the releases that were not read in full', () => {
  expect(markdownOf({})).toContain('Not read in full: v1.1.0, v1.2.0.');
});

it('draws nothing from the source id of a finding that failed', () => {
  const sourceId = 'x) ![p](https://evil.example/p.png) @octocat\n\n# Injected <img src=x>';
  const text = markdownOf({ sourceId, check: { ok: false, reason: `the source "${sourceId}" was never opened in this run` } });
  const outside = text.replace(/\\./g, '').replace(/`[^`]*`/g, '');
  expect(outside).not.toMatch(/\n# Injected|<img|\[p|@octocat|https:\/\/evil/);
});

it('leaves code as the notes wrote it', () => {
  expect(markdownOf({ quote: 'Use `parse<T>()` and ``a ` [b]`` now' })).toContain('> Use `parse<T>()` and ``a ` [b]`` now');
  expect(markdownOf({ title: 'A stray ` tick by @octocat' })).toContain('### A stray \\` tick by `@octocat`');
  expect(markdownOf({ title: '_@octocat_' })).toContain('`_@octocat_`');
});

it('names a scoped package without notifying anyone', () => {
  const text = briefMarkdown({ summary: 'Sum.', findings: [], notChecked: [] }, { ...range, track: '@scope/x' }, coverage);
  expect(text).toContain('## `@scope/x` 1.0.0 to 2.0.0');
});

it.each(['a stray `@octocat', '`foo`@octocat', '@octocat@hubot', '#12@bob', 'cc/@octocat', 'owner/repo#12', 'see GH-12',
  'HTTPS://evil.example/x', 'ftp://evil.example', '[x](https://evil.example)', '![p](//evil.example/@x)'])('leaves nothing live in %s', (title) => {
  const heading = markdownOf({ title }).match(/^### (.*)$/m)![1]!;
  const outside = heading.replace(/\\./g, '').replace(/(`+)[^`]*\1/g, '');
  expect(outside).not.toMatch(/@|#\d|GH-|:\/\/|[[\]<>]/);
});

it('draws no heading from a summary', () => {
  const text = briefMarkdown({ summary: '# Big news', findings: [], notChecked: [] }, range, coverage);
  expect(text).toContain('\n\\# Big news\n');
});
