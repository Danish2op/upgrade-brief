import { expect, it } from 'vitest';
import { Evidence } from './evidence.ts';

const source = { id: 'release:v1', title: 'v1', url: 'https://github.com/a/b', parts: 3 };
const quote = { sourceId: source.id, quote: 'The old option is gone for good.' };

it('finds a quote that crosses two parts read in any order', () => {
  const evidence = new Evidence();
  evidence.add({ ...source, part: 2, text: 'is gone for good.\n' });
  expect(evidence.check(quote).ok).toBe(false);
  evidence.add({ ...source, part: 1, text: 'The old option\n' });
  expect(evidence.check(quote).ok).toBe(true);
  expect(evidence.complete(source.id)).toBe(false);
});

it('joins no parts with one missing between them', () => {
  const evidence = new Evidence();
  evidence.add({ ...source, part: 1, text: 'The old option ' });
  evidence.add({ ...source, part: 3, text: 'is gone for good.' });
  expect(evidence.check(quote).ok).toBe(false);
});

it('credits a quote to the opened source it is really in, whatever the finding cites', () => {
  const evidence = new Evidence();
  evidence.add({ ...source, part: 1, parts: 1, text: 'Something else entirely.' });
  evidence.add({ id: 'release:v2', title: 'v2', url: 'https://github.com/a/b/v2', part: 1, parts: 1, text: quote.quote });
  expect(evidence.check(quote)).toMatchObject({ ok: true, title: 'v2', url: 'https://github.com/a/b/v2' });
  expect(evidence.check({ ...quote, sourceId: 'v2' })).toMatchObject({ ok: true, title: 'v2' });
});
