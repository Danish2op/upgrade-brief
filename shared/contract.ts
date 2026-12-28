// The shapes that cross a boundary: what the MCP tools return to the page, and what the model must submit. Both
// sides import these schemas, so the server, the page and the model are held to one definition.

import { z } from 'zod';

// Owner and name as GitHub accepts them. The name may not be `.` or `..`, which would climb the API's path.
export const REPO_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/(?!\.{1,2}$)[\w.-]{1,100}$/;

export const repoSchema = z.string().regex(REPO_PATTERN, 'Use the form owner/name, such as colinhacks/zod.');
export const versionSchema = z.string().trim().min(1).max(100);
export const tagSchema = z.string().min(1).max(200);
export const partSchema = z.number().int().min(1).max(50);

export const releaseSummarySchema = z.object({
  tag: z.string(),
  version: z.string(),
  name: z.string(),
  publishedAt: z.string().nullable(),
  prerelease: z.boolean(),
  url: z.string(),
  // The length of the notes, so an empty or one line release shows as such before anyone reads it.
  characters: z.number(),
});
export type ReleaseSummary = z.infer<typeof releaseSummarySchema>;

export const releaseRangeSchema = z.object({
  repo: z.string(),
  // The package the tags belong to: '' for plain tags (v1.2.3), or a name such as `@tanstack/react-query`.
  track: z.string(),
  from: z.string(),
  to: z.string(),
  // Newest first: every release after `from`, up to and including `to`.
  releases: z.array(releaseSummarySchema),
  // The packages this repository publishes releases for, most releases first.
  tracks: z.array(z.string()),
  // What the caller must know before trusting the list to be whole.
  warnings: z.array(z.string()),
});
export type ReleaseRange = z.infer<typeof releaseRangeSchema>;

// The text of a source, a part at a time. `id` is what a finding cites.
export const sourceTextSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string(),
  part: z.number(),
  parts: z.number(),
  text: z.string(),
  note: z.string().optional(),
});
export type SourceText = z.infer<typeof sourceTextSchema>;

export const issueHitsSchema = z.object({
  total: z.number(),
  issues: z.array(z.object({ number: z.number(), title: z.string(), state: z.string(), url: z.string() })),
});

export const IMPACTS = ['breaking', 'deprecation', 'behavior', 'security'] as const;
export type Impact = (typeof IMPACTS)[number];
export const RELEVANCE = ['affects-you', 'may-affect-you', 'unlikely'] as const;

export const findingSchema = z.object({
  title: z.string().trim().min(1).max(160).describe('What changed, in one line.'),
  impact: z.enum(IMPACTS),
  relevance: z.enum(RELEVANCE)
    .describe('Judged against the usage the visitor described. Use may-affect-you when they described none.'),
  action: z.string().trim().min(1).max(600).describe('What the visitor should do or check.'),
  sourceId: z.string().trim().min(1).max(220)
    .describe('The `id` of the source the quote is from, exactly as the tool gave it.'),
  quote: z.string().trim().min(1).max(500)
    .describe('One continuous passage copied word for word from that source. No ellipsis, no paraphrase.'),
});
export type Finding = z.infer<typeof findingSchema>;

export const briefSchema = z.object({
  summary: z.string().trim().min(1).max(900).describe('Two or three plain sentences.'),
  findings: z.array(findingSchema).max(25),
  // Left out by some models when there is nothing to name.
  notChecked: z.array(z.string().trim().min(1).max(300)).max(10).default([])
    .describe('What you could not read or confirm. Empty when nothing was left out.'),
});
export type Brief = z.infer<typeof briefSchema>;
