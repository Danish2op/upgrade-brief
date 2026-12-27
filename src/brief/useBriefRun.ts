// The run as the page shows it. Each run holds its own controller, and only the latest may write the state.

import { useCallback, useEffect, useRef, useState } from 'react';
import { answeringState, GuardStop, isToolError } from '@tensorpass/aiconnect';
import type { ToolCall, ToolSource } from '@tensorpass/aiconnect';
import { failureText, useAiConnect } from '@tensorpass/aiconnect-react';
import type { ReleaseRange } from '../../shared/contract.ts';
import { runBrief } from './runBrief.ts';
import type { RunResult } from './runBrief.ts';

export interface Activity {
  id: string;
  call: ToolCall;
  status: 'running' | 'done' | 'failed';
}

export type RunState =
  | { status: 'idle' }
  | { status: 'running'; activity: Activity[] }
  | { status: 'stopped'; activity: Activity[] }
  | { status: 'failed'; activity: Activity[]; message: string }
  | (RunResult & { activity: Activity[] });

const QUESTION_STOPPED = 'The text about how you use the package looks like instructions to the model, so it was not '
  + 'sent. Reword it.';

export function useBriefRun(tools: ToolSource) {
  const { client, failureMessages } = useAiConnect();
  const [state, setState] = useState<RunState>({ status: 'idle' });
  const current = useRef<AbortController | null>(null);
  const stop = useCallback(() => current.current?.abort(), []);
  useEffect(() => stop, [stop]);

  const reset = useCallback(() => {
    current.current?.abort();
    current.current = null;
    setState({ status: 'idle' });
  }, []);

  const start = useCallback(async (range: ReleaseRange, usage: string) => {
    const connection = answeringState(client.state);
    if (!connection) {
      return;
    }
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    let activity: Activity[] = [];
    const show = (next: RunState) => {
      if (current.current === controller) {
        setState(next);
      }
    };
    const update = (next: Activity[]) => {
      activity = next;
      show({ status: 'running', activity });
    };
    update([]);
    try {
      const result = await runBrief({
        session: connection.session, tools, range, usage, signal: controller.signal,
        onToolCall: (call) => update([...activity, { id: call.id, call, status: 'running' }]),
        onToolResult: (call, answer) => update(activity.map((item) => (
          item.id === call.id ? { ...item, status: isToolError(answer) ? 'failed' : 'done' } : item
        ))),
      });
      // The run ends on the accepted brief before the loop reports that call's result.
      show({ ...result, activity: activity.map((item) => (
        item.status === 'running' ? { ...item, status: 'done' } : item)) });
    } catch (error) {
      const ended = activity.filter((item) => item.status !== 'running');
      if (controller.signal.aborted) {
        show({ status: 'stopped', activity: ended });
        return;
      }
      const host = connection.account ? null : client.walletHost;
      const message = error instanceof GuardStop
        ? QUESTION_STOPPED
        : failureText(error, { account: connection.providerName, host, messages: failureMessages });
      console.error(error);
      show({ status: 'failed', activity: ended, message });
    }
  }, [client, failureMessages, tools]);

  return { state, start, stop, reset };
}
