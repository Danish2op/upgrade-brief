import { describe, expect, it } from 'vitest';
import { InvalidRangeError, parseTag, selectRange, splitParts } from './releases.ts';
import type { RawRelease } from './releases.ts';

const release = (tag: string, extra: Partial<RawRelease> = {}): RawRelease => ({
  tag_name: tag, name: tag, body: `Notes of ${tag}`, published_at: '2026-01-01T00:00:00Z', prerelease: false,
  draft: false, html_url: `https://github.com/a/b/releases/tag/${tag}`, ...extra,
});
const tagsOf = (raw: RawRelease[], from: string, to: string, track?: string) => (
  selectRange(raw, { repo: 'a/b', from, to, track }, false).releases.map(({ tag }) => tag)
);

describe('parseTag', () => {
  it.each([
    ['v1.2.3', '', '1.2.3'],
    ['1.2.3', '', '1.2.3'],
    ['release-1.2.3', '', '1.2.3'],
    ['v8.5.0-beta.0', '', '8.5.0-beta.0'],
    ['create-vite@9.4.2', 'create-vite', '9.4.2'],
    ['@tanstack/react-query@5.108.11', '@tanstack/react-query', '5.108.11'],
    ['core-v2.0.0-rc.1', 'core', '2.0.0-rc.1'],
    ['v2.0', '', '2.0.0'],
    ['v2.0.0-20240101.1', '', '2.0.0-20240101.1'],
    ['v1.2.3-4.1', '', '1.2.3-4.1'],
    ['v1.0.0+build-1.2', '', '1.0.0'],
    ['node-18.20-v1.4.0', 'node-18.20', '1.4.0'],
    ['cli@2.1', 'cli', '2.1.0'],
    ['v2.0-beta.1', '', '2.0.0-beta.1'],
  ])('%s', (tag, track, version) => {
    expect(parseTag(tag)).toEqual({ track, version });
  });

  it.each(['release-2026-12-27-0749', 'nightly', 'v1'])('%s is no semantic version', (tag) => {
    expect(parseTag(tag)).toBeNull();
  });
});

describe('selectRange', () => {
  it('leaves out the current version, keeps the target, and sorts by version whatever the order of publishing', () => {
    // 1.9.1 is a backport published after 2.1.0, as GitHub lists it.
    const raw = ['v1.9.1', 'v2.1.0', 'v2.0.0', 'v1.9.0', 'v1.8.0'].map((tag) => release(tag));
    expect(tagsOf(raw, '1.9.0', '2.1.0')).toEqual(['v2.1.0', 'v2.0.0', 'v1.9.1']);
  });

  it('compares numbers, not text', () => {
    expect(tagsOf([release('v1.10.0'), release('v1.9.0')], '1.9.0', '1.10.0')).toEqual(['v1.10.0']);
  });

  it('keeps the packages of one repository apart', () => {
    const raw = ['v8.1.0', 'create-vite@8.0.5', 'v8.0.0', 'create-vite@8.0.1'].map((tag) => release(tag));
    expect(tagsOf(raw, '7.0.0', '9.0.0')).toEqual(['v8.1.0', 'v8.0.0']);
    expect(tagsOf(raw, '7.0.0', '9.0.0', 'create-vite')).toEqual(['create-vite@8.0.5', 'create-vite@8.0.1']);
    expect(tagsOf(raw, 'create-vite@8.0.1', '9.0.0')).toEqual(['create-vite@8.0.5']);
  });

  it('leaves pre-releases out and says so, unless a bound is one', () => {
    const raw = [release('v2.0.0'), release('v2.0.0-rc.1', { prerelease: true }), release('v1.0.0')];
    const range = selectRange(raw, { repo: 'a/b', from: '1.0.0', to: '2.0.0' }, false);
    expect(range.releases.map(({ tag }) => tag)).toEqual(['v2.0.0']);
    expect(range.warnings).toEqual(['1 pre-release(s) in this range are left out.']);
    expect(tagsOf(raw, '1.0.0', '2.0.0-rc.1')).toEqual(['v2.0.0-rc.1']);
  });

  it('never shows a draft', () => {
    expect(tagsOf([release('v2.0.0', { draft: true })], '1.0.0', '2.0.0')).toEqual([]);
  });

  it('warns when the target is not released and when the list was cut before the lower bound', () => {
    const range = selectRange([release('v2.0.0')], { repo: 'a/b', from: '1.0.0', to: '3.0.0' }, true);
    expect(range.warnings).toHaveLength(2);
    expect(range.warnings.join(' ')).toMatch(/No release is tagged 3\.0\.0.*older ones in this range may be missing/);
  });

  it('warns of a cut list even when a late backport of an older version is in it', () => {
    const raw = ['v15.1.0', 'v15.0.0', 'v13.5.9'].map((tag) => release(tag));
    expect(selectRange(raw, { repo: 'a/b', from: '14.0.0', to: '15.1.0' }, true).warnings)
      .toEqual([expect.stringContaining('Only the newest 3 releases')]);
  });

  it('keeps a major release tagged v2.0, and names a tag it cannot read', () => {
    const raw = ['v2.0.1', 'v2.0', 'nightly', 'v1.9.1'].map((tag) => release(tag));
    const range = selectRange(raw, { repo: 'a/b', from: '1.9.1', to: '2.0.1' }, false);
    expect(range.releases.map(({ tag }) => tag)).toEqual(['v2.0.1', 'v2.0']);
    expect(range.warnings).toEqual([expect.stringMatching(/^1 release\(s\).*such as nightly\.$/)]);
  });

  it('refuses a range that goes nowhere and a version it cannot read', () => {
    expect(() => tagsOf([], '2.0.0', '2.0.0')).toThrow(InvalidRangeError);
    expect(() => tagsOf([], 'latest', '2.0.0')).toThrow(/"latest" is not a semantic version/);
  });

  it('reads 5 and 5.1 as people mean them', () => {
    const range = selectRange([], { repo: 'a/b', from: '4', to: 'v5.1' }, false);
    expect([range.from, range.to]).toEqual(['4.0.0', '5.1.0']);
  });
});

describe('splitParts', () => {
  it('loses nothing, stays under the limit and breaks at a line', () => {
    const text = Array.from({ length: 200 }, (_, index) => `- change number ${index}`).join('\n');
    const parts = splitParts(text, 500);
    expect(parts.join('')).toBe(text);
    expect(parts.every((part) => part.length <= 500)).toBe(true);
    expect(parts.slice(0, -1).every((part) => part.endsWith('\n'))).toBe(true);
  });

  it('splits a text without line breaks', () => {
    expect(splitParts('x'.repeat(25), 10).map((part) => part.length)).toEqual([10, 10, 5]);
  });
});
