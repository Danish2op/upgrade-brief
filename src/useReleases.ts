// The release list on the page. A new query aborts the one before it, so a slow answer never replaces a newer one.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ToolSource } from '@tensorpass/aiconnect';
import type { ReleaseRange } from '../shared/contract.ts';
import { loadReleases } from './releases.ts';
import type { UpgradeQuery } from './releases.ts';

export type ReleasesState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; range: ReleaseRange }
  | { status: 'failed'; message: string };

export function useReleases(tools: ToolSource) {
  const [state, setState] = useState<ReleasesState>({ status: 'idle' });
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  const load = useCallback(async (query: UpgradeQuery) => {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    setState({ status: 'loading' });
    try {
      const range = await loadReleases(tools, query, controller.signal);
      if (!controller.signal.aborted) {
        setState({ status: 'ready', range });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        const known = error instanceof Error && error.name === 'Error';
        setState({ status: 'failed', message: known ? error.message : 'The release list could not be loaded. Try again.' });
      }
    }
  }, [tools]);
  return { state, load };
}
