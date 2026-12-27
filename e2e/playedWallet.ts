// AI Wallet as the browser tests play it, with a scripted model. The page, AI Connect, the server and the brief's checks
// are the real ones. These tests say nothing about a real wallet or a real model; README.md gives the steps for that.

import type { Page } from '@playwright/test';

// One step of the scripted model: the tools it calls, `hang` to never answer, or a failure as the wallet sends it.
export type Step = { calls: [name: string, args: object][] } | { text: string } | 'hang' | { status: number; code: string };

export async function playWallet(page: Page, steps: Step[], connected = true): Promise<void> {
  await page.addInitScript(({ script, startsConnected }) => {
    let at = 0;
    let link = startsConnected;
    const linked = () => (link ? { connected: true, providerName: 'Scripted AI', model: 'script-1' } : { connected: false });
    const request = async (method: string, _params: unknown, onEvent?: (event: unknown) => void, signal?: AbortSignal) => {
      if (method === 'connect') {
        link = true;
      }
      if (method !== 'chat') {
        return linked();
      }
      const step = script[at++] ?? { text: 'Nothing to add.' };
      onEvent?.({ kind: 'start', providerName: 'Scripted AI', model: 'script-1' });
      if (step === 'hang') {
        return new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(signal.reason));
        });
      }
      if ('status' in step) {
        throw Object.assign(new Error('scripted failure'), step);
      }
      const toolCalls = 'calls' in step
        ? step.calls.map(([name, args], index) => ({ id: `call_${at}_${index}`, name, arguments: args })) : [];
      return { message: { role: 'assistant', content: 'text' in step ? step.text : '', toolCalls }, model: 'script-1',
        finishReason: toolCalls.length > 0 ? 'toolCalls' : 'stop' };
    };
    Object.assign(window, { aiwallet: { isAIWallet: true, host: 'extension', onLink: () => () => undefined, request } });
  }, { script: steps, startsConnected: connected });
}
