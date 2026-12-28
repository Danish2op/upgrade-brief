// What the model has read in this run: each source's text as the tools returned it. A finding is checked against this
// record and nothing else, so a source the model names without having opened it proves nothing.

import type { Finding, SourceText } from '../../shared/contract.ts';
import { isTooShort, Notes } from './quote.ts';

interface Source {
  id: string;
  title: string;
  url: string;
  parts: number;
  read: Map<number, string>;
  // Prepared at the first check after a part was read.
  passages?: Notes[];
}

export type Check =
  // `context` is what the quote stands under in the notes, with the passage itself when the quote leaves part out.
  | { ok: true; title: string; url: string; context: string[] }
  // `nearest` is the line the model may have meant, which helps it repair the quote.
  | { ok: false; reason: string; url?: string; nearest?: string };

export class Evidence {
  private readonly sources = new Map<string, Source>();

  add({ id, title, url, part, parts, text }: SourceText): void {
    const source = this.sources.get(id) ?? { id, title, url, parts, read: new Map<number, string>() };
    source.read.set(part, text);
    source.passages = undefined;
    this.sources.set(id, source);
  }

  // Parts that follow each other are read as one text, so a quote may cross the place where a source was split.
  private passages(source: Source): Notes[] {
    if (source.passages) {
      return source.passages;
    }
    const passages: string[] = [];
    let previous = Number.NaN;
    for (const [part, text] of [...source.read].sort((a, b) => a[0] - b[0])) {
      if (part === previous + 1) {
        passages[passages.length - 1] += text;
      } else {
        passages.push(text);
      }
      previous = part;
    }
    return source.passages = passages.map((text) => new Notes(text));
  }

  // The cited source is looked at first, then the others: a real quote under the wrong id is credited to the source it
  // is in, which is the one the page links.
  check({ sourceId, quote }: Pick<Finding, 'sourceId' | 'quote'>): Check {
    const cited = this.sources.get(sourceId);
    if (isTooShort(quote)) {
      return { ok: false, reason: 'the quote is too short to prove anything', url: cited?.url };
    }
    for (const source of new Set([...(cited ? [cited] : []), ...this.sources.values()])) {
      for (const passage of this.passages(source)) {
        const found = passage.find(quote);
        if (found) {
          return { ok: true, title: source.title, url: source.url, context: found.context };
        }
      }
    }
    return cited
      ? { ok: false, reason: `the quote is not in the text that was read from ${sourceId}`, url: cited.url,
        nearest: this.passages(cited).map((passage) => passage.nearest(quote)).find(Boolean) }
      : { ok: false, reason: `the source "${sourceId}" was never opened in this run` };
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
