// The brief as Markdown for a pull request or a ticket. A finding whose quote was not found says so there too.

import type { ReleaseRange } from '../../shared/contract.ts';
import type { CheckedBrief, Coverage } from './briefTools.ts';

const collapse = (text: string) => text.replace(/\s+/g, ' ').trim();
// Outside code, the marks that would open a link, an image, an HTML tag or code.
const escaped = (text: string) => text.replace(/[[\]<>\\`]/g, '\\$&');

// A word that GitHub would turn into a link, a mention or an issue reference, wherever in the word that part is.
const LIVE = /[^\s`]*(?:@|#\d|\bGH-\d|:\/\/|www\.)[^\s`]*/gi;
const CODE = /(?<!`)(`+)(?!`)(?:[^`]|(?<!`)(?!\1(?!`))`+)*?(?<!`)\1(?!`)/g;

// Such words become code, but for the punctuation around them.
function withoutLive(text: string): string {
  let out = '';
  let at = 0;
  for (const match of text.matchAll(LIVE)) {
    const [, open = '', word = '', close = ''] = /^([("'[]*)(.*?)([)"'\].,;:!?]*)$/.exec(match[0])!;
    out += `${escaped(text.slice(at, match.index) + open)}\`${word}\`${escaped(close)}`;
    at = match.index + match[0].length;
  }
  return out + escaped(text.slice(at));
}

// Text of the model or of the notes for a page of GitHub, so a pasted brief draws no link the model wrote, notifies
// nobody and links no issue of the wrong repository. Code stays as it is.
function quiet(text: string): string {
  const line = collapse(text);
  const pieces: string[] = [];
  let at = 0;
  for (const match of line.matchAll(CODE)) {
    pieces.push(withoutLive(line.slice(at, match.index)), match[0]);
    at = match.index + match[0].length;
  }
  pieces.push(withoutLive(line.slice(at)));
  // Two ticks that meet would read as one longer mark. A `#` at the start would open a heading.
  return pieces.filter(Boolean).reduce((out, piece) => (
    out.endsWith('`') && piece.startsWith('`') ? `${out} ${piece}` : out + piece), '')
    .replace(/\\``/g, '\\` `').replace(/^#{1,6}(?=\s|$)/, '\\$&');
}

export function briefMarkdown(brief: CheckedBrief, range: ReleaseRange, coverage: Coverage, finished = true): string {
  const name = range.track || range.repo;
  const findings = brief.findings.map(({ title, impact, relevance, action, quote, check, sourceId }) => [
    `### ${quiet(title)}`,
    '',
    `${impact}, ${relevance.replaceAll('-', ' ')}. Model's advice, not checked: ${quiet(action)}`,
    '',
    `> ${quiet(quote)}`,
    '',
    ...(check.ok ? check.context.flatMap((passage) => [`In the notes: ${passage.split('\n').map(quiet).filter(Boolean).join(' / ')}`, '']) : []),
    check.ok ? `Source: [${escaped(collapse(check.title))}](${check.url})` : `**Quote not verified** (${quiet(sourceId)}): ${quiet(check.reason)}`,
  ].join('\n'));
  const unread = coverage.unread.length > 0 ? ` Not read in full: ${coverage.unread.map(quiet).join(', ')}.` : '';
  const notChecked = brief.notChecked.length > 0
    ? ['## Not checked', '', ...brief.notChecked.map((item) => `- ${quiet(item)}`)].join('\n')
    : '';
  return [
    `## ${quiet(name)} ${range.from} to ${range.to}`,
    finished ? '' : '**Unfinished draft.** The run ended before the model handed in a brief that passed the check.',
    quiet(brief.summary),
    `Release notes read in full: ${coverage.complete} of ${coverage.releases}.${unread} Written by an AI model; quotes were matched against the release notes and issues it opened.`,
    ...findings,
    notChecked,
  ].filter(Boolean).join('\n\n') + '\n';
}
