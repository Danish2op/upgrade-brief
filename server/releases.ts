// Which releases lie between two versions. Kept free of any request, since this is the part a wrong answer would
// come from: tags of several packages in one repository, backports published out of order, and pre-releases.

import semver from 'semver';
import type { ReleaseRange, ReleaseSummary } from '../shared/contract.ts';

export interface RawRelease {
  tag_name: string;
  name: string | null;
  body: string | null;
  published_at: string | null;
  prerelease: boolean;
  draft: boolean;
  html_url: string;
}

export interface ParsedTag {
  track: string;
  version: string;
}

// A tag is an optional package name, a separator, an optional `v` and a semantic version: `v1.2.3`,
// `@tanstack/react-query@5.1.0`, `create-vite@9.0.0`, `core-v2.0.0`, `release/1.2.0`. `v2.0` reads as 2.0.0.
// The forms are tried in this order, so `v1.2.3-4.1` is a pre-release and not version 4.1 of a package `v1.2.3`.
const REST = String.raw`(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?`;
const TAGS = [
  new RegExp(String.raw`^v?(?<version>\d+\.\d+\.\d+${REST})$`),
  new RegExp(String.raw`^(?<track>.+?)[@/_-]v?(?<version>\d+\.\d+\.\d+${REST})$`),
  new RegExp(String.raw`^(?:(?<track>(?!v?\d).+?)[@/_-])?v?(?<short>\d+\.\d+)(?<rest>${REST})$`),
];
// Words that say "a release" and name no package.
const NO_PACKAGE = new Set(['release', 'releases', 'version', 'v']);

export function parseTag(tag: string): ParsedTag | null {
  const groups = TAGS.map((form) => form.exec(tag)?.groups).find(Boolean);
  const version = groups && semver.valid(groups.version ?? `${groups.short}.0${groups.rest}`);
  if (!version) {
    return null;
  }
  const track = groups.track ?? '';
  return { track: NO_PACKAGE.has(track.toLowerCase()) ? '' : track, version };
}

export class InvalidRangeError extends Error {}

function parseBound(input: string, label: string): ParsedTag {
  // `5.0` and `5` read as 5.0.0, as people write a version they are on.
  const parsed = parseTag(input) ?? parseTag(input.replace(/^v?(\d+)$/, '$1.0.0'));
  if (!parsed) {
    throw new InvalidRangeError(`The ${label} version "${input}" is not a semantic version such as 4.2.0.`);
  }
  return parsed;
}

function tracksByCount(tags: ParsedTag[]): string[] {
  const counts = new Map<string, number>();
  for (const { track } of tags) {
    counts.set(track, (counts.get(track) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([track]) => track);
}

export interface RangeQuery {
  repo: string;
  from: string;
  to: string;
  track?: string;
}

export function selectRange(raw: RawRelease[], { repo, from, to, track }: RangeQuery, listCut: boolean): ReleaseRange {
  const lower = parseBound(from, 'current');
  const upper = parseBound(to, 'target');
  if (!semver.lt(lower.version, upper.version)) {
    throw new InvalidRangeError(`The target version ${upper.version} must be newer than the current ${lower.version}.`);
  }
  const parsed = raw.filter((release) => !release.draft)
    .flatMap((release) => {
      const tag = parseTag(release.tag_name);
      return tag ? [{ release, tag }] : [];
    });
  const tracks = tracksByCount(parsed.map(({ tag }) => tag));
  // The package the caller named, or the one a bound names. Plain tags win over the packages beside them.
  const chosen = track ?? (upper.track || lower.track || (tracks.includes('') ? '' : tracks[0] ?? ''));
  const ofTrack = parsed.filter(({ tag }) => tag.track === chosen);
  const wantsPrereleases = Boolean(semver.prerelease(lower.version) ?? semver.prerelease(upper.version));
  const isPre = ({ release, tag }: (typeof ofTrack)[number]) => release.prerelease || semver.prerelease(tag.version);
  const between = ofTrack.filter(({ tag }) => semver.gt(tag.version, lower.version)
    && semver.lte(tag.version, upper.version));
  const kept = between.filter((item) => wantsPrereleases || !isPre(item));

  const warnings: string[] = [];
  if (raw.length > 0 && parsed.length === 0) {
    warnings.push('None of the release tags of this repository is a semantic version, so no range can be computed.');
  }
  if (kept.length < between.length) {
    warnings.push(`${between.length - kept.length} pre-release(s) in this range are left out.`);
  }
  if (ofTrack.length > 0 && !ofTrack.some(({ tag }) => semver.eq(tag.version, upper.version))) {
    warnings.push(`No release is tagged ${upper.version}, so the list ends at the newest one before it.`);
  }
  // An old version in the list proves nothing here: it may be a late backport, with the releases between not read.
  if (listCut) {
    warnings.push(`Only the newest ${raw.length} releases of this repository were read, so older ones in this range may be missing.`);
  }
  const unread = raw.filter((release) => !release.draft && !parseTag(release.tag_name));
  if (parsed.length > 0 && unread.length > 0) {
    warnings.push(`${unread.length} release(s) of this repository are left out, since their tag is no version, such as ${unread[0]!.tag_name}.`);
  }

  const releases: ReleaseSummary[] = kept
    .sort((a, b) => semver.rcompare(a.tag.version, b.tag.version))
    .map(({ release, tag }) => ({
      tag: release.tag_name,
      version: tag.version,
      name: release.name?.trim() || release.tag_name,
      publishedAt: release.published_at,
      prerelease: release.prerelease,
      url: release.html_url,
      characters: release.body?.trim().length ?? 0,
    }));
  return { repo, track: chosen, from: lower.version, to: upper.version, releases, tracks, warnings };
}

export const PART_LENGTH = 12_000;

// A long text in parts that break at a line, so a quote is rarely cut in two. The parts joined give the text back.
export function splitParts(text: string, length = PART_LENGTH): string[] {
  const parts: string[] = [];
  let rest = text;
  while (rest.length > length) {
    const line = rest.lastIndexOf('\n', length - 1);
    const end = line > length / 2 ? line + 1 : length;
    parts.push(rest.slice(0, end));
    rest = rest.slice(end);
  }
  parts.push(rest);
  return parts;
}
