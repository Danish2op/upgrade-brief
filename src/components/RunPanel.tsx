import { answeringState } from '@tensorpass/aiconnect';
import { ConnectButton, useAiConnect } from '@tensorpass/aiconnect-react';
import type { ReleaseRange } from '../../shared/contract.ts';
import { MAX_USAGE_LENGTH } from '../brief/runBrief.ts';
import type { Activity, useBriefRun } from '../brief/useBriefRun.ts';

function lineOf({ call }: Activity): string {
  const { tag, part, query, number } = call.arguments;
  switch (call.name) {
    case 'list_releases': return 'Looked at the release list';
    case 'read_release': return `Read ${String(tag)}${Number(part) > 1 ? `, part ${String(part)}` : ''}`;
    case 'search_issues': return `Searched issues for "${String(query)}"`;
    case 'read_issue': return `Read issue #${String(number)}`;
    default: return 'Handed in the brief for checking';
  }
}

function failureOf({ call, reason }: Activity): string {
  return call.name === 'submit_brief' ? 'sent back for repair' : `failed: ${reason ?? 'no reason given'}`;
}

function ActivityList({ activity }: { activity: Activity[] }) {
  return (
    <ol className="activity">
      {activity.map((item) => (
        <li key={item.id} data-status={item.status}>
          {lineOf(item)}
          {item.status === 'running' && <span className="meta"> running</span>}
          {item.status === 'failed' && <span className="meta failed"> {failureOf(item)}</span>}
        </li>
      ))}
    </ol>
  );
}

function Connection() {
  const { state, client } = useAiConnect();
  const answering = answeringState(state);
  if (state.status === 'connected') {
    return (
      <p className="note">
        Answered by {state.providerName}{state.model ? `, ${state.model}` : ''}.{' '}
        <button type="button" className="link" onClick={() => void (state.account ? client.signOut() : client.disconnect())}>
          Disconnect
        </button>
      </p>
    );
  }
  return (
    <div className="connect">
      <ConnectButton />
      <p className="note">
        {answering
          ? 'Or use one of TensorPass\'s free answers. The free provider may train on what you send.'
          : 'The brief runs on your own AI account. AI Wallet keeps your credential to itself. An OpenRouter sign in is kept in '
            + 'this browser, in this site\'s storage, until you disconnect.'}
      </p>
    </div>
  );
}

interface Props {
  range: ReleaseRange;
  run: ReturnType<typeof useBriefRun>;
  // Kept by the page, so another list does not erase it.
  usage: string;
  onUsage: (usage: string) => void;
}

export function RunPanel({ range, run, usage, onUsage }: Props) {
  const { state: connection } = useAiConnect();
  const { state, start, stop } = run;
  const running = state.status === 'running';
  const canRun = answeringState(connection) !== null;
  return (
    <section aria-labelledby="run-title">
      <h2 id="run-title">Write the brief</h2>
      <Connection />
      <label>
        How you use it (optional)
        <textarea value={usage} onChange={(event) => onUsage(event.target.value)} rows={3} disabled={running}
          maxLength={MAX_USAGE_LENGTH}
          placeholder="We validate API responses with z.object().strict() and use z.string().email()." />
      </label>
      <div className="actions">
        {running
          ? <button type="button" onClick={stop}>Stop</button>
          : (
            <button type="button" onClick={() => void start(range, usage)} disabled={!canRun}>
              {state.status === 'idle' ? 'Write brief' : 'Write it again'}
            </button>
          )}
      </div>
      {state.status !== 'idle' && <ActivityList activity={state.activity} />}
      <div aria-live="polite">
        {running && <p className="note">{state.activity.length === 0 ? 'Waiting for the model…' : 'Working…'}</p>}
        {state.status === 'stopped' && <p className="note">{state.draft ? 'Stopped. The last draft is below.' : 'Stopped. No brief was written.'}</p>}
        {state.status === 'done' && <p className="visually-hidden">The brief is ready.</p>}
      </div>
      {state.status === 'failed' && <p className="alert" role="alert">{state.message}</p>}
      {state.status === 'noBrief' && (
        <p className="alert" role="alert">
          {state.draft ? 'The model gave up before its brief passed the check. The last draft is below.'
            : 'The model ended without a brief this page could check.'} It opened {state.coverage.opened} of{' '}
          {state.coverage.releases} releases. Try again, or connect a model that handles tools better.
        </p>
      )}
    </section>
  );
}
