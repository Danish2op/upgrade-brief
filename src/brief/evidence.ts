// What the model has read in this run: each source's text as the tools returned it. A finding is checked against this
// record and nothing else, so a source the model names without having opened it proves nothing.

import type { Finding, SourceText } from '../../shared/contract.ts';
import { containsQuote, MIN_QUOTE_LENGTH, normalize } from './quote.ts';

interface Source {
  id: string;
  title: string;
  url: string;
  parts: number;
  read: Map<number, string>;
}

export type Check = { ok: true; title: string; url: string } | { ok: false; reason: string; url?: string };

export class Evidence {
  private readonly sources = new Map<string, Source>();

  add({ id, title, url, part, parts, text }: SourceText): void {
    const source = this.sources.get(id) ?? { id, title, url, parts, read: new Map<number, string>() };
    source.read.set(part, text);
    this.sources.set(id, source);
  }

  // Parts that follow each other are read as one text, so a quote may cross the place where a source was split.
  private passages({ read }: Source): string[] {
    const passages: string[] = [];
    let previous = Number.NaN;
    for (const [part, text] of [...read].sort((a, b) => a[0] - b[0])) {
      if (part === previous + 1) {
        passages[passages.length - 1] += text;
      } else {
        passages.push(text);
      }
      previous = part;
    }
    return passages;
  }

  check({ sourceId, quote }: Pick<Finding, 'sourceId' | 'quote'>): Check {
    const source = this.sources.get(sourceId);
    if (!source) {
      return { ok: false, reason: `the source "${sourceId}" was never opened in this run` };
    }
    if (normalize(quote).length < MIN_QUOTE_LENGTH) {
      return { ok: false, reason: 'the quote is too short to prove anything', url: source.url };
    }
    return this.passages(source).some((text) => containsQuote(text, quote))
      ? { ok: true, title: source.title, url: source.url }
      : { ok: false, reason: `the quote is not in the text that was read from ${sourceId}`, url: source.url };
  }

  // Whether every part of the source was read.
  complete(id: string): boolean {
    const source = this.sources.get(id);
    return source !== undefined && source.read.size === source.parts;
  }

  opened(id: string): boolean {
    return this.sources.has(id);
  }
}
