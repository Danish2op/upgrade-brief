// Whether a quote is really in a text, and what it leaves out. The text is Markdown, and a model copies either its
// source or the page it draws, so a quote is looked for in both. Emphasis, code ticks and link targets may be missing
// from a copy. Words, their order, numbers, names and the case of letters may not differ, and a match stays inside one
// paragraph, list item or heading unless the quote shows the break too.

// Shorter than this, a quote such as "removed" would match almost any release.
export const MIN_QUOTE_LENGTH = 12;
const MAX_NEAREST = 300;
const MAX_CONTEXTS = 3;
const MAX_PASSAGE = 800;
// Places looked at for one form of a quote. Past this the words are so common that more places say nothing.
const MAX_MATCHES = 40;
// The share of a quote's words a block must hold to pass as the one it was meant to copy.
const NEAR = 0.6;

// Between two blocks. A quote on one line never holds it, so it cannot run two list items together.
const BREAK = '\n';
const MARKER = /^\s*(?:(?:[-*+]|\d{1,3}[.)])\s+|#{1,6}\s+|(?:>\s?)+)/;
const ITEM = /^\s*(?:[-*+]|(\d{1,3})[.)])\s/;
const HEADING = /^\s*#{1,6}\s/;
const RULE = /^\s*(?:[-*_=]\s*){3,}$/;
const FENCE = /^\s*(`{3,}|~{3,})([^`]*)$/;

interface Block {
  text: string;
  kind: 'text' | 'item' | 'heading' | 'code';
}

// The text without its HTML comments, which the page does not show. One that never ends hides the rest.
function withoutComments(text: string): string {
  let out = '';
  let at = 0;
  for (;;) {
    const start = text.indexOf('<!--', at);
    if (start === -1) {
      return out + text.slice(at);
    }
    if (text[start - 1] === '`') {
      out += text.slice(at, start + 4);
      at = start + 4;
      continue;
    }
    const end = text.indexOf('-->', start);
    out += text.slice(at, start);
    if (end === -1) {
      return out;
    }
    at = end + 3;
  }
}

// Whether a line goes on with the block before it. A number starts a list in the middle of a paragraph only when it is
// 1, so "requires Node\n18. Older ones fail." is one paragraph, as on the page.
function continues(line: string, before: Block): boolean {
  if (before.kind === 'code') {
    return true;
  }
  const item = ITEM.exec(line);
  if (item) {
    return before.kind === 'text' && item[1] !== undefined && Number(item[1]) !== 1;
  }
  return !MARKER.test(line) && !line.trimStart().startsWith('|');
}

// The paragraphs, list items, headings, table rows and fenced code of a text. A wrapped line belongs to the one before.
function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  let open = false;
  let fence: string | null = null;
  for (const line of text.split(/\r?\n/)) {
    const mark = FENCE.exec(line);
    if (mark && (fence === null || (mark[1]!.startsWith(fence) && !mark[2]!.trim()))) {
      fence = fence === null ? mark[1]! : null;
      open = false;
    } else if (fence === null && (!line.trim() || RULE.test(line))) {
      open = false;
    } else if (open && continues(line, blocks[blocks.length - 1]!)) {
      blocks[blocks.length - 1]!.text += `\n${line}`;
    } else {
      const kind = fence !== null ? 'code' : HEADING.test(line) ? 'heading' : ITEM.test(line) ? 'item' : 'text';
      blocks.push({ text: line, kind });
      open = kind !== 'heading';
    }
  }
  return blocks;
}

const indentOf = ({ text }: Block) => text.length - text.trimStart().length;

// What a block stands under: its heading, the line that opens its list, and the items it is nested in. A finding such
// as "Removed the callback API" means the opposite under "Reverted in this release".
function above(blocks: Block[], at: number): string[] {
  const found: string[] = [];
  let depth = indentOf(blocks[at]!);
  let inList = blocks[at]!.kind === 'item';
  for (let index = at - 1; index >= 0; index -= 1) {
    const block = blocks[index]!;
    if (block.kind === 'heading') {
      return blocks[at]!.kind === 'heading' ? found : [block.text.trim(), ...found];
    }
    if (block.kind === 'item' && indentOf(block) < depth) {
      depth = indentOf(block);
      inList = true;
      found.unshift(block.text.trim());
    } else if (block.kind === 'text' && indentOf(block) <= depth) {
      if (inList && block.text.trim().endsWith(':')) {
        found.unshift(block.text.trim());
      }
      inList = false;
    }
  }
  return found;
}

const collapse = (text: string) => text.replace(/\s+/g, ' ').trim();
const plainMarks = (text: string) => text.normalize('NFC').replace(/[\u2018\u2019]/g, "'")
  .replace(/[\u201C\u201D]/g, '"').replace(/[\u2010-\u2014]/g, '-').replaceAll('\u2026', '...');

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', '#39': "'", '#x27': "'", apos: "'",
  nbsp: ' ', mdash: '-', ndash: '-', hellip: '...' };
const ENTITY = /&(lt|gt|amp|quot|#39|#x27|apos|nbsp|mdash|ndash|hellip);/g;
const BREAKING_TAG = /<\/?(?:details|div|h[1-6]|li|ol|p|pre|summary|table|tbody|thead|tr|ul)(?:\s[^<>]{0,300})?\/?>/gi;
const INLINE_TAG = /<\/?(?:a|b|code|em|i|img|ins|kbd|samp|span|strong|u)(?:\s[^<>]{0,300})?\/?>/gi;
const LINK_TEXT = String.raw`!?\[((?:[^[\]]|\[[^[\]]{0,100}\]){0,500})\]`;
const INLINE_LINK = new RegExp(String.raw`${LINK_TEXT}\(((?:[^\s()]|\([^\s()]{0,200}\)){0,500})(?:\s+(?:"[^"]{0,200}"|'[^']{0,200}'))?\)`, 'g');
const REFERENCE_LINK = new RegExp(String.raw`${LINK_TEXT}\[([^[\]]{0,100})\]`, 'g');
const DEFINITION = /^ {0,3}\[([^[\]]{1,100})\]:\s*\S/gm;
const ANCHOR = /<a\s[^<>]{0,300}>/i;

// A block as the page draws it. What is in code is set aside first, so `__dirname` keeps its underscores. Struck out
// text and exponents keep their marks: without them they would read as text that stands, or as other numbers.
// `labels` are those of the links the notes define: `[Breaking][core]` is a link only when `core` is one of them. With
// `links`, links stay as written, for a quote that shows where they lead.
function drawn({ text, kind }: Block, labels: ReadonlySet<string>, links = false): string {
  if (kind === 'code') {
    return collapse(plainMarks(text));
  }
  const spans: string[] = [];
  const keep = (value: string) => `\uE000${spans.push(value) - 1}\uE001`;
  const marked = text.replace(MARKER, '').replace(/[\uE000\uE001]/g, '')
    .replace(/(?<!`)(`{1,3})(?!`)([^`](?:[^`]|`(?!`)){0,999}?)(?<!`)\1(?!`)/g, (_match, _ticks, inner: string) => keep(inner))
    .replace(/\\([!-/:-@[-`{-~])/g, (_match, mark: string) => keep(mark))
    .replace(INLINE_LINK, links ? '$&' : '$1')
    .replace(REFERENCE_LINK, (match, words: string, label: string) => (
      !links && labels.has((label || words).toLowerCase()) ? words : match))
    .replace(/<(https?:\/\/[^\s<>]{1,500})>/g, '$1')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(BREAKING_TAG, '\uE002')
    .replace(INLINE_TAG, (tag) => (links && ANCHOR.test(tag) ? tag : ''))
    .replace(ENTITY, (_match, name: string) => ENTITIES[name]!);
  const bare = marked
    .replace(/(\*{1,3})(?=[^\s*])([^*]{1,2000}?)(?<=[^\s*])\1/g, '$2')
    .replace(/(?<![\p{L}\p{N}_])(_{1,3})(?=[^\s_])((?:[^_]|(?<=[\p{L}\p{N}])_(?=[\p{L}\p{N}])){1,2000}?)(?<=[^\s_])\1(?![\p{L}\p{N}_])/gu, '$2')
    .replace(/(\*{2})(?=[^\s*])([^*]{1,2000}?)(?<=[^\s*])\1/g, '$2');
  const whole = bare.replace(/\uE000(\d+)\uE001/g, (_match, index: string) => spans[Number(index)]!);
  return plainMarks(whole).split('\uE002').map(collapse).filter(Boolean).join(BREAK);
}

// Whether a cut at this place goes through a word, a name or a number: `in|compatible`, `max_|age`, `18|.19`.
function splitsWord(text: string, at: number): boolean {
  const before = text.slice(Math.max(0, at - 2), at);
  const after = text.slice(at, at + 2);
  return (/[\p{L}\p{N}_]$/u.test(before) && /^[\p{L}\p{N}_]/u.test(after))
    || (/\d$/.test(before) && /^[.,]\d/.test(after))
    || (/\d[.,]$/.test(before) && /^\d/.test(after));
}

const NO_LABELS: ReadonlySet<string> = new Set();
const wordsOf = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);

// A text in one of its two forms, with the place where each block starts.
class Reading {
  readonly text: string;
  private readonly starts: number[] = [];

  constructor(parts: string[]) {
    let text = '';
    for (const part of parts) {
      text += text ? BREAK : '';
      this.starts.push(text.length);
      text += part;
    }
    this.text = text;
  }

  // The blocks a match touches, and whether it takes them whole but for a stop at the end.
  touched(at: number, length: number): { first: number; last: number; whole: boolean } {
    const blockAt = (place: number) => Math.max(0, this.starts.findLastIndex((start) => start <= place));
    const first = blockAt(at);
    const last = blockAt(at + length - 1);
    const end = last + 1 < this.starts.length ? this.starts[last + 1]! - 1 : this.text.length;
    return { first, last, whole: at === this.starts[first] && /^[\s.;:]*$/.test(this.text.slice(at + length, end)) };
  }

  around(at: number, length: number): string {
    const start = Math.max(0, at - MAX_PASSAGE / 2);
    const end = Math.min(this.text.length, at + length + MAX_PASSAGE / 2);
    return `${start > 0 ? '…' : ''}${this.text.slice(start, end)}${end < this.text.length ? '…' : ''}`;
  }

  * matches(wanted: string): Generator<number> {
    for (let at = this.text.indexOf(wanted); at !== -1; at = this.text.indexOf(wanted, at + 1)) {
      if (!splitsWord(this.text, at) && !splitsWord(this.text, at + wanted.length)) {
        yield at;
      }
    }
  }
}

// A form a quote may have in the notes. `altered` says it differs from the quote in a way the reader should see.
interface Form {
  text: string;
  altered: boolean;
}

// A quote may start in the middle of a sentence and be given a capital.
function withOtherFirstCase({ text, altered }: Form): Form[] {
  const first = text[0] ?? '';
  const other = first === first.toLowerCase() ? first.toUpperCase() : first.toLowerCase();
  return /^\p{L}\p{Ll}*(?![\p{L}\p{N}_.(])/u.test(text)
    ? [{ text, altered }, { text: other + text.slice(1), altered: true }] : [{ text, altered }];
}

const showsLinks = (quote: string) => quote.search(INLINE_LINK) !== -1 || ANCHOR.test(quote);

export class Notes {
  private readonly blocks: Block[];
  private readonly labels: ReadonlySet<string>;
  private readonly page: Reading;
  private readonly linked: Reading;
  private readonly markdown: Reading;

  constructor(source: string) {
    const text = withoutComments(source);
    this.labels = new Set([...text.matchAll(DEFINITION)].map((match) => match[1]!.toLowerCase()));
    this.blocks = blocksOf(text);
    this.page = new Reading(this.blocks.map((block) => drawn(block, this.labels)));
    this.linked = new Reading(this.blocks.map((block) => drawn(block, this.labels, true)));
    this.markdown = new Reading(this.blocks.map((block) => collapse(plainMarks(block.text))));
  }

  private formsOf(quote: string, links: boolean): Form[] {
    const joined = (blocks: Block[]) => blocks.map((block) => drawn(block, this.labels, links)).filter(Boolean).join(BREAK);
    const parts = blocksOf(quote);
    const lines = quote.split(/\r?\n/).map((text): Block => ({ text, kind: 'text' }));
    // `> 16` may be a quoted "16" or a comparison.
    const altered = parts.some(({ text }) => /^\s*>/.test(text));
    const forms: Form[] = [
      { text: collapse(plainMarks(quote)), altered: false },
      { text: parts.map(({ text }) => collapse(plainMarks(text))).join(BREAK), altered: false },
      { text: joined(parts), altered },
      // List items copied from the page, a line each and without their marks.
      { text: joined(lines), altered },
    ].flatMap(withOtherFirstCase);
    return forms.filter(({ text }, index) => text && forms.findIndex((other) => other.text === text) === index);
  }

  // Where the quote is, or null. `context` is what the reader needs to judge it: the heading and items it stands under,
  // and the whole passage when the quote leaves part of it out. "remove support for Node 16" is a true quote of "We did
  // not remove support for Node 16".
  find(quote: string): { context: string[] } | null {
    if (isTooShort(quote)) {
      return null;
    }
    const links = showsLinks(quote);
    const context = new Set<string>();
    const seen = new Set<string>();
    let found = false;
    for (const reading of [links ? this.linked : this.page, this.markdown]) {
      for (const { text, altered } of this.formsOf(quote, links)) {
        let count = 0;
        for (const at of reading.matches(text)) {
          found = true;
          count += 1;
          const { first, last, whole } = reading.touched(at, text.length);
          // The same place often matches in both readings.
          if (!seen.has(`${first}-${last}`)) {
            seen.add(`${first}-${last}`);
            const blocks = this.blocks.slice(first, last + 1);
            const passage = blocks.map((block) => block.text.trim()).join('\n');
            const cut = !whole || altered || blocks.some(({ text: own, kind }) => (
              kind === 'code' || /^\s*[-*+]\s+\[[ xX]\]\s/.test(own)));
            const lines = [...above(this.blocks, first).map((line) => shortened(line)),
              ...(cut ? [passage.length > MAX_PASSAGE ? reading.around(at, text.length) : passage] : [])];
            if (lines.length > 0) {
              context.add(lines.join('\n'));
            }
          }
          if (context.size === MAX_CONTEXTS || count === MAX_MATCHES) {
            break;
          }
        }
        if (context.size === MAX_CONTEXTS) {
          return { context: [...context] };
        }
      }
    }
    return found ? { context: [...context] } : null;
  }

  // The block that shares most words with a quote that was not found, or nothing when none comes close.
  nearest(quote: string): string | undefined {
    const wanted = wordsOf(quote);
    let best = { share: 0, text: '' };
    for (const { text } of this.blocks) {
      const held = wordsOf(text);
      const share = [...wanted].filter((word) => held.has(word)).length / wanted.size;
      if (share >= NEAR && share > best.share) {
        best = { share, text: text.trim() };
      }
    }
    return best.text ? shortened(best.text) : undefined;
  }
}

function shortened(text: string): string {
  return text.length <= MAX_NEAREST ? text
    : `${text.slice(0, text.lastIndexOf(' ', MAX_NEAREST) + 1 || MAX_NEAREST).trimEnd()}…`;
}

export function isTooShort(quote: string): boolean {
  return blocksOf(quote).map((block) => drawn(block, NO_LABELS)).join(' ').replace(/[^\p{L}\p{N}]+$/u, '').length < MIN_QUOTE_LENGTH - 1;
}
