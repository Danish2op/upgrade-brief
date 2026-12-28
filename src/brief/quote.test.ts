import { describe, expect, it } from 'vitest';
import { Notes } from './quote.ts';

const containsQuote = (source: string, quote: string) => new Notes(source).find(quote) !== null;
const contextOf = (source: string, quote: string) => new Notes(source).find(quote)?.context;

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

describe('a quote cut out of a longer word or number', () => {
  it.each([
    ['The new parser is incompatible with Node 18.', 'compatible with Node 18.'],
    ['This release requires Node 18.19 or later.', 'This release requires Node 18'],
    ['Raises the limit to 1024 entries per page.', 'the limit to 1024 entries per pag'],
    ['Works with version 14.2 of the runtime.', '4.2 of the runtime.'],
    ['Pin the peer to ~4.2.0 of the runtime.', 'Pin the peer to 4.2.0 of the runtime.'],
  ])('is not in "%s"', (source, quote) => {
    expect(containsQuote(source, quote)).toBe(false);
  });

  it('is found where the same words also stand alone', () => {
    expect(containsQuote('It was incompatible with Node 18. Now compatible with Node 18.', 'compatible with Node 18'))
      .toBe(true);
  });
});

// Each pair once passed as a match. The first is what the notes say, the second what a model could make of it.
describe('a quote that says something else', () => {
  it.each([
    ['two list items run together', '- Added `createServer()`\n- Removed `listen()`', 'createServer() Removed'],
    ['a list item and a heading', '## Added\n- createServer()\n## Removed\n- listen()', 'createServer() Removed'],
    ['two paragraphs', 'Callbacks still work.\n\nRemoved in the next major.', 'Callbacks still work. Removed in'],
    ['two HTML list items', '<ul><li>Added createServer()</li><li>Removed listen()</li></ul>', 'createServer() Removed'],
    ['swapped names that differ by an underscore', '`max_age` is renamed to `maxage`', 'maxage is renamed to max_age'],
    ['swapped names that differ by case', '`URLParser` is renamed to `UrlParser`', 'UrlParser is renamed to URLParser'],
    ['a name without its underscores', '`__dirname` is no longer defined', 'dirname is no longer defined'],
    ['a name cut at an underscore', '`max_age` is no longer read', 'age is no longer read'],
    ['another link target', 'See [the guide](https://good.example/x) first.', 'See [the guide](https://evil.example/y) first.'],
    ['a product as one number', 'waits 2*30 seconds by default', 'waits 230 seconds by default'],
    ['an exponent as digits', 'holds 2¹⁰ entries at most', 'holds 210 entries at most'],
    ['an exponent in HTML', 'holds 2<sup>10</sup> entries at most', 'holds 210 entries at most'],
    ['another label in brackets', '[Breaking][core] Removed the legacy flag', '[Breaking][cli] Removed the legacy flag'],
    ['another index', 'arr[0][1] is now null by default', 'arr[0][2] is now null by default'],
    ['an index left out', 'Reads arr[0][1] as null by default', 'Reads arr0 as null by default'],
    ['two link targets swapped', 'See [the guide](https://x.example/a) or [the notes](https://x.example/b).',
      'See [the guide](https://x.example/b) or [the notes](https://x.example/a).'],
    ['a shorter link target', 'Read [the guide](https://x.example/v10) first.', 'Read [the guide](https://x.example/v1) first.'],
    ['another target in HTML', 'Read [the guide](https://x.example/a) first.', 'Read <a href="https://evil.example">the guide</a> first.'],
    ['a comment the page does not show', 'Notes\n<!--\n\nRemoved the callback API\n\n-->\nMore', 'Removed the callback API'],
    ['a number cut at its separator', 'Raises the limit to 1,000', 'Raises the limit to 1'],
  ])('refuses %s', (_name, source, quote) => {
    expect(containsQuote(source, quote)).toBe(false);
  });
});

describe('an honest copy of the page GitHub draws', () => {
  it.each([
    ['a link with a title', 'Read [the guide](https://x.example/a "Guide") first.', 'Read the guide first.'],
    ['an address with brackets', 'See [Foo](https://x.example/Foo_(bar)) for more.', 'See Foo for more.'],
    ['a reference link', 'Read [the guide][1] before upgrading.\n\n[1]: https://x.example', 'Read the guide before upgrading.'],
    ['brackets in a link', 'Fixes the [`a[0]` bug](https://x.example/1) for good.', 'Fixes the a[0] bug for good.'],
    ['a bare link', 'Read <https://x.example/z> before upgrading.', 'Read https://x.example/z before upgrading.'],
    ['HTML code', 'The <code>parse()</code> method now throws.', 'The parse() method now throws.'],
    ['HTML entities', 'Returns a Map&lt;K, V&gt; from now on.', 'Returns a Map<K, V> from now on.'],
    ['an escaped mark', 'The max\\_age option is now required.', 'The max_age option is now required.'],
    ['a name with underscores, without its ticks', 'The `__init__` hook is gone for good.', 'The __init__ hook is gone for good.'],
    ['generics in code', 'Use `parse<T>()` in place of `read<T>()`.', 'Use parse<T>() in place of read<T>().'],
    ['emphasis', 'This is **a _really_ big** change.', 'This is a really big change.'],
    ['a quote that starts mid sentence, in upper case', 'From now on callbacks are gone.', 'Callbacks are gone.'],
    ['two list items with their marks', '- Added one thing\n- Removed another', '- Added one thing\n- Removed another'],
    ['a link with its target', 'Read [the **guide**](https://x.example/a) first.', 'Read [the guide](https://x.example/a) first.'],
    ['two list items without their marks', '- Added one thing\n- Removed another', 'Added one thing\nRemoved another'],
    ['a wrapped line that starts with a number', 'This requires Node\n18. Older ones fail.', 'This requires Node 18. Older ones fail.'],
    ['text after a fence on one line', '```npm i foo```\n**Drop** support for `Node 16` now', 'Drop support for Node 16 now'],
    ['text after a longer fence', '````md\n```\n````\n**Drop** support for `Node 16` now', 'Drop support for Node 16 now'],
    ['an entity for an apostrophe', 'It doesn&#x27;t throw any more.', "It doesn't throw any more."],
    ['code in a fence', '```js\nconst a = await load();\nrun(a);\n```', 'const a = await load(); run(a);'],
  ])('finds %s', (_name, source, quote) => {
    expect(containsQuote(source, quote)).toBe(true);
  });
});

describe('the text around a quote that leaves some of it out', () => {
  it('shows a "not" the quote dropped, also in wrapped lines', () => {
    expect(contextOf('# Notes\n- We did not remove support for `Node 16`.\n- Other', 'remove support for Node 16'))
      .toEqual(['# Notes\n- We did not remove support for `Node 16`.']);
    expect(contextOf('We did not\nremove support for Node 16 or\nNode 18.', 'remove support for Node 16 or Node 18.'))
      .toEqual(['We did not\nremove support for Node 16 or\nNode 18.']);
  });

  it('shows every place the words are in', () => {
    expect(contextOf('- Soon we remove support for Node 16.\n- We did not remove support for Node 16.', 'remove support for Node 16'))
      .toHaveLength(2);
  });

  it.each([
    ['~~Node 16 support is removed~~ Postponed.', 'Node 16 support is removed'],
    ['<18 is no longer supported', '18 is no longer supported'], ['!isValid is now the default', 'isValid is now the default'],
    ['-1 is now returned for a miss', '1 is now returned for a miss'], ['~4.2.0 of the runtime', '4.2.0 of the runtime'],
  ])('shows the sign cut from "%s"', (source, quote) => {
    expect(contextOf(source, quote)).toEqual([source]);
  });

  it.each([
    ['its heading', '## Reverted in this release\n- Removed the callback API', '## Reverted in this release'],
    ['the item it is nested in', '- These did not happen:\n  - Removed the callback API', '- These did not happen:'],
    ['the line that opens its list', 'These did not happen:\n\n- Removed the callback API', 'These did not happen:'],
    ['an empty check box', '- [ ] Removed the callback API', '- [ ] Removed the callback API'],
    ['the sign of a diff', '```diff\n- Removed the callback API\n```', '- Removed the callback API'],
    ['a correction further down', '- Removed the callback API\n- Correction: we have not Removed the callback API',
      '- Correction: we have not Removed the callback API'],
    ['a name in another case', '`proxy` is no longer exported', '`proxy` is no longer exported', 'Proxy is no longer exported'],
    ['a comparison read as a quotation', '- 16 is the minimum version', '- 16 is the minimum version', '> 16 is the minimum version'],
  ])('shows %s', (_name, source, shown, quote = 'Removed the callback API') => {
    expect(contextOf(source, quote)).toEqual([shown]);
  });

  it('keeps a very long passage short, with the quote in it', () => {
    const [passage] = contextOf(`${'word '.repeat(5_000)}we removed the callback API ${'word '.repeat(5_000)}`, 'removed the callback API')!;
    expect(passage!.length).toBeLessThan(1_000);
    expect(passage).toContain('we removed the callback API');
  });

  it('says nothing when the quote is the whole line', () => {
    expect(contextOf('- We did not remove `x` at all.\n- Other', 'We did not remove x at all')).toEqual([]);
  });
});

it('points a near miss at the line it was meant to copy, and an invention at nothing', () => {
  const notes = new Notes(SOURCE);
  expect(notes.nearest('Dropped support for Node 16, see guide')).toContain('support for `Node 16`');
  expect(notes.nearest('The cache layer was rewritten from scratch')).toBeUndefined();
});

it('reads hostile notes in reasonable time', () => {
  const start = performance.now();
  for (const text of ['*a ', '[a', '`', '_a ', '<', '[a](', '``a`', '~~']) {
    new Notes(text.repeat(125_000 / text.length)).find('a quote that is nowhere');
  }
  for (const [text, quote] of [['a ', 'a a a a a a a'], ['- xx aaaa bbbb cccc\n', 'aaaa bbbb cccc'], ['<!--', 'a quote that is nowhere']] as const) {
    const notes = new Notes(text.repeat(125_000 / text.length));
    for (let finding = 0; finding < 25; finding += 1) {
      notes.find(quote);
    }
  }
  expect(performance.now() - start).toBeLessThan(4_000);
});
