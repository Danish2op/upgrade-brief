// The release list as the page asks for it: the same MCP tool the server offers everyone, checked against the shared
// schema before anything draws it.

import { isToolError } from '@tensorpass/aiconnect';
import type { ToolSource } from '@tensorpass/aiconnect';
import { releaseRangeSchema, REPO_PATTERN } from '../shared/contract.ts';
import type { ReleaseRange } from '../shared/contract.ts';

export interface UpgradeQuery {
  repo: string;
  from: string;
  to: string;
  track?: string;
}

// `owner/name` out of what people paste: the name itself, or the address of any page of the repository.
export function repoFrom(input: string): string | null {
  const path = input.trim().replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, '');
  const repo = path.split(/[/?#]/).slice(0, 2).join('/').replace(/\.git$/, '');
  return REPO_PATTERN.test(repo) ? repo : null;
}

export async function loadReleases(tools: ToolSource, query: UpgradeQuery, signal: AbortSignal): Promise<ReleaseRange> {
  const result = await tools.callTool('list_releases', { ...query }, { signal }).catch((error: unknown) => {
    // The MCP client's error for an HTTP failure carries its status.
    throw (error as { status?: unknown } | null)?.status === 429
      ? new Error('Too many requests from your address. Try again in a minute.') : error;
  });
  const text = typeof result === 'string' ? result : '';
  if (isToolError(text)) {
    throw new Error(text.replace(/^Tool error: /, ''));
  }
  return releaseRangeSchema.parse(JSON.parse(text));
}
