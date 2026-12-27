import { expect, it } from 'vitest';
import type { ReleaseRange } from '../../shared/contract.ts';
import type { CheckedFinding } from './briefTools.ts';
import { briefMarkdown } from './markdown.ts';

const range: ReleaseRange = { repo: 'a/b', track: '', from: '1.0.0', to: '2.0.0', releases: [], tracks: [], warnings: [] };
const coverage = { releases: 3, opened: 2, complete: 1 };
const finding: CheckedFinding = { title: 'Change', impact: 'breaking', relevance: 'unlikely', action: 'Check `x`.',
  sourceId: 'release:v2.0.0', quote: 'The words\nof the note', check: { ok: true, title: 'v2.0.0', url: 'https://github.com/a/b' } };
const markdownOf = (extra: Partial<CheckedFinding>) => (
  briefMarkdown({ summary: 'Sum.', findings: [{ ...finding, ...extra }], notChecked: ['Issues'] }, range, coverage));

it('carries the source, the coverage and what was not checked', () => {
  const text = markdownOf({});
  expect(text).toContain('> The words of the note\n\nSource: [v2.0.0](https://github.com/a/b)');
  expect(text).toContain('Release notes read in full: 1 of 3.');
  expect(text).toContain('- Issues');
});

it('says when a quote was not verified', () => {
  expect(markdownOf({ check: { ok: false, reason: 'never opened' } })).toContain('**Quote not verified**');
});

it('draws no link, image or HTML the model wrote', () => {
  const text = markdownOf({ title: '![x](https://evil.example/?d=1)', action: '[click](https://evil.example) <img src=x>' });
  expect(text).toContain('!\\[x\\](https://evil.example/?d=1)');
  expect(text).toContain('\\[click\\](https://evil.example) \\<img src=x\\>');
});
