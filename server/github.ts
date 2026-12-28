// Reads public data from the GitHub REST API. Every method is a GET. Answers are kept for a few minutes, since the
// page and the model read the same releases, and GitHub allows an address without a token 60 requests an hour.

import { z } from 'zod';
import type { RawRelease } from './releases.ts';

const API = 'https://api.github.com';
const TIMEOUT_MS = 10_000;
const CACHE_MS = 5 * 60_000;
// Listed notes are kept longer than the list, since a slow model may read for longer than the list stays fresh.
const LISTED_MS = 30 * 60_000;
const CACHE_ENTRIES = 300;
const LISTED_REPOS = 20;
const PAGE_SIZE = 100;
// 500 releases. Past that, `listCut` tells the caller that the list may not reach its lower version.
const MAX_PAGES = 5;
const SEARCH_RESULTS = 10;

// A failure whose words are safe to show to a visitor and useful to a model.
export class GitHubError extends Error {}

const repoInfoSchema = z.object({ private: z.boolean(), full_name: z.string() });
const releaseSchema: z.ZodType<RawRelease> = z.object({
  tag_name: z.string(),
  name: z.string().nullable(),
  body: z.string().nullish().transform((body) => body ?? null),
  published_at: z.string().nullable(),
  prerelease: z.boolean(),
  draft: z.boolean(),
  html_url: z.string(),
});
const issueSchema = z.object({
  number: z.number(),
  title: z.string(),
  state: z.string(),
  html_url: z.string(),
  body: z.string().nullable(),
  repository_url: z.string(),
});
const searchSchema = z.object({
  total_count: z.number(),
  items: z.array(issueSchema),
});

export interface GitHubOptions {
  token?: string;
  fetch?: typeof fetch;
  now?: () => number;
}

function failureOf(response: Response, what: string): GitHubError {
  const { status, headers } = response;
  const limited = status === 429 || (status === 403
    && (headers.get('x-ratelimit-remaining') === '0' || headers.has('retry-after')));
  if (limited) {
    const reset = Number(headers.get('x-ratelimit-reset'));
    const when = reset > 0 ? ` It resets at ${new Date(reset * 1000).toISOString().slice(11, 16)} UTC.` : '';
    return new GitHubError(`GitHub's request limit is used up.${when}`);
  }
  return new GitHubError(status === 404
    ? `GitHub has no public ${what}.`
    : `GitHub answered ${status} for ${what}.`);
}

// The words of a search without the marks that give them another meaning. A qualifier needs its colon, so without one
// `repo:other/name` cannot move the search to another repository, and `TypeError:` still counts as a word.
export function plainSearchWords(query: string): string {
  return query.split(/[\s"():]+/).map((word) => word.replace(/^-+/, '').replace(/^(?:AND|OR|NOT)$/, (operator) => operator.toLowerCase()))
    .filter(Boolean).join(' ');
}

const isOf = (repo: string, { repository_url: url }: { repository_url: string }) => (
  url.toLowerCase().endsWith(`/repos/${repo}`.toLowerCase()));

export class GitHubReader {
  private readonly token: string | undefined;
  private readonly fetch: typeof fetch;
  private readonly now: () => number;
  private readonly cache = new Map<string, { until: number; value: Promise<unknown> }>();

  // The releases of the repositories listed last. GitHub's list holds the notes too, so reading the 30 releases of an
  // upgrade costs no request, where 60 an hour is all an address without a token has.
  private readonly listed = new Map<string, { until: number; releases: RawRelease[] }>();

  constructor({ token, fetch: fetchImpl = fetch, now = Date.now }: GitHubOptions = {}) {
    this.token = token;
    this.fetch = fetchImpl;
    this.now = now;
  }

  // Requests made at once for one path share its answer. A failure is not kept, so the next call asks again.
  private get<T>(path: string, schema: z.ZodType<T>, what: string): Promise<T> {
    const held = this.cache.get(path);
    if (held && held.until > this.now()) {
      return held.value as Promise<T>;
    }
    const value = this.request(path, schema, what);
    this.cache.delete(path);
    if (this.cache.size >= CACHE_ENTRIES) {
      this.cache.delete(this.cache.keys().next().value!);
    }
    const entry = { until: this.now() + CACHE_MS, value };
    this.cache.set(path, entry);
    value.catch(() => {
      if (this.cache.get(path) === entry) {
        this.cache.delete(path);
      }
    });
    return value;
  }

  private async request<T>(path: string, schema: z.ZodType<T>, what: string): Promise<T> {
    let response: Response;
    let body: unknown;
    try {
      response = await this.fetch(`${API}${path}`, {
        headers: {
          accept: 'application/vnd.github+json',
          'user-agent': 'upgrade-brief',
          'x-github-api-version': '2022-11-28',
          ...(this.token && { authorization: `Bearer ${this.token}` }),
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      body = response.ok ? await response.json() : null;
    } catch {
      throw new GitHubError('GitHub could not be reached. Try again in a moment.');
    }
    if (!response.ok) {
      throw failureOf(response, what);
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new GitHubError(`GitHub sent an answer for ${what} that this app cannot read.`);
    }
    return parsed.data;
  }

  // A server token may see private repositories, which this app must never serve. Every read passes here first.
  // Returns the repository's name of today, since GitHub still answers a renamed one under its old name.
  private async publicName(repo: string): Promise<string> {
    const info = await this.get(`/repos/${repo}`, repoInfoSchema, `repository ${repo}`);
    if (info.private) {
      throw new GitHubError(`GitHub has no public repository ${repo}.`);
    }
    return info.full_name;
  }

  async releases(asked: string): Promise<{ releases: RawRelease[]; listCut: boolean }> {
    const repo = await this.publicName(asked);
    const releases: RawRelease[] = [];
    let listCut = true;
    for (let page = 1; page <= MAX_PAGES && listCut; page += 1) {
      const path = `/repos/${repo}/releases?per_page=${PAGE_SIZE}&page=${page}`;
      const batch = await this.get(path, z.array(releaseSchema), `releases of ${repo}`);
      releases.push(...batch);
      listCut = batch.length === PAGE_SIZE;
    }
    this.listed.delete(repo);
    if (this.listed.size >= LISTED_REPOS) {
      this.listed.delete(this.listed.keys().next().value!);
    }
    this.listed.set(repo, { until: this.now() + LISTED_MS, releases });
    return { releases, listCut };
  }

  async release(asked: string, tag: string): Promise<RawRelease> {
    const repo = await this.publicName(asked);
    const listed = this.listed.get(repo);
    const held = listed && listed.until > this.now()
      ? listed.releases.find((release) => release.tag_name === tag && !release.draft) : undefined;
    return held ?? this.get(`/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`, releaseSchema, `release ${tag}`);
  }

  async issue(asked: string, number: number) {
    const repo = await this.publicName(asked);
    const issue = await this.get(`/repos/${repo}/issues/${number}`, issueSchema, `issue #${number} of ${repo}`);
    // GitHub sends the reader of a transferred issue on to its new repository, which nothing here has checked.
    if (!isOf(repo, issue)) {
      throw new GitHubError(`GitHub has no public issue #${number} of ${repo}.`);
    }
    return issue;
  }

  async searchIssues(asked: string, query: string) {
    const repo = await this.publicName(asked);
    const words = plainSearchWords(query);
    if (!words) {
      throw new GitHubError('Search with plain words.');
    }
    const q = encodeURIComponent(`repo:${repo} is:issue ${words}`);
    const found = await this.get(`/search/issues?q=${q}&per_page=${SEARCH_RESULTS}`, searchSchema, 'issue search');
    return { total: found.total_count, items: found.items.filter((item) => isOf(repo, item)) };
  }
}
