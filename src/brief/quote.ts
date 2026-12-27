// Whether a quote is really in a text. Both sides lose the marks a model drops or changes when it copies Markdown:
// emphasis, code ticks, link targets, curly quotes, line breaks and letter case. The words, their order and the
// numbers stay, so a paraphrase does not match.

// Shorter than this, a quote such as "removed" would match almost any release.
export const MIN_QUOTE_LENGTH = 12;

export function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/!?\[([^\]]*)\]\([^)\s]*\)/g, '$1')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2010-\u2014]/g, '-')
    .replace(/[*_`~]/g, '')
    .replace(/^\s*(?:#{1,6}|>|[-+])\s+/gm, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function containsQuote(source: string, quote: string): boolean {
  const wanted = normalize(quote);
  return wanted.length >= MIN_QUOTE_LENGTH && normalize(source).includes(wanted);
}
