import { useCallback, useEffect, useRef, useState } from 'react';
import type { ToolSource } from '@tensorpass/aiconnect';
import { useBriefRun } from './brief/useBriefRun.ts';
import { BriefView } from './components/BriefView.tsx';
import { ReleaseList } from './components/ReleaseList.tsx';
import { RunPanel } from './components/RunPanel.tsx';
import { UpgradeForm } from './components/UpgradeForm.tsx';
import type { UpgradeQuery } from './releases.ts';
import { useReleases } from './useReleases.ts';

// The upgrade lives in the address, so a reload or a shared link opens the same one.
function queryFromAddress(): UpgradeQuery | null {
  const params = new URLSearchParams(location.search);
  const [repo, from, to] = ['repo', 'from', 'to'].map((name) => params.get(name));
  return repo && from && to ? { repo, from, to, track: params.get('track') ?? undefined } : null;
}

function keepInAddress(query: UpgradeQuery): void {
  const params = new URLSearchParams({ repo: query.repo, from: query.from, to: query.to });
  if (query.track !== undefined) {
    params.set('track', query.track);
  }
  history.replaceState(null, '', `?${params}`);
}

export function App({ tools }: { tools: ToolSource }) {
  const [initial] = useState(queryFromAddress);
  const query = useRef(initial);
  const { state: releases, load } = useReleases(tools);
  const run = useBriefRun(tools);
  const { reset } = run;

  // A brief belongs to its range, so a new list drops it and stops a run that is still reading the old one.
  const open = useCallback((next: UpgradeQuery) => {
    query.current = next;
    keepInAddress(next);
    reset();
    void load(next);
  }, [load, reset]);
  useEffect(() => {
    if (initial) {
      void load(initial);
    }
  }, [initial, load]);

  return (
    <div className="page">
      <header>
        <h1>Upgrade Brief</h1>
        <p>
          What breaks between two versions of a dependency, read from its GitHub releases by your own AI account.
          Each finding carries a quote, and this page checks that the quote is really in the notes.
        </p>
      </header>
      <main>
        <UpgradeForm initial={initial} loading={releases.status === 'loading'} onSubmit={open} />
        <div aria-live="polite">
          {releases.status === 'loading' && <p className="note">Loading releases from GitHub…</p>}
        </div>
        {releases.status === 'failed' && <p className="alert" role="alert">{releases.message}</p>}
        {releases.status === 'ready' && (
          <>
            <ReleaseList
              range={releases.range}
              onTrack={(track) => query.current && open({ ...query.current, track })}
            />
            {releases.range.releases.length > 0 && <RunPanel range={releases.range} run={run} />}
            {run.state.status === 'done' && (
              <BriefView brief={run.state.brief} coverage={run.state.coverage} range={releases.range} />
            )}
          </>
        )}
      </main>
      <footer>
        <p>
          Runs on <a href="https://github.com/tensorpass/aiconnect">AI Connect</a>. The notes and your description go
          to the AI account you connect. This site keeps neither.
        </p>
      </footer>
    </div>
  );
}
