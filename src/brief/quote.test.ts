import { describe, expect, it } from 'vitest';
import { containsQuote } from './quote.ts';

const SOURCE = `## Breaking
- **Drop** support for \`Node 16\`. See [the guide](https://example.com/a_b).
- \`z.string().email()\` is now deprecated\r
  in favor of \u201Cz.email()\u201D \u2014 use it`;

describe('containsQuote', () => {
  it.each([
    ['the raw Markdown', '**Drop** support for `Node 16`. See [the guide](https://example.com/a_b).'],
    ['the words as a page draws them', 'Drop support for Node 16. See the guide.'],
    ['a line break as a space and plain quotes', 'is now deprecated in favor of "z.email()" - use it'],
  ])('finds %s', (_name, quote) => {
    expect(containsQuote(SOURCE, quote)).toBe(true);
  });

  it.each([
    ['a paraphrase', 'Support for Node 16 was dropped'],
    ['another number', 'Drop support for Node 18.'],
    ['words left out with an ellipsis', 'Drop support for ... the guide'],
    ['a quote too short to prove anything', 'Drop'],
    ['marks alone', '**** ____ ````'],
  ])('refuses %s', (_name, quote) => {
    expect(containsQuote(SOURCE, quote)).toBe(false);
  });
});
