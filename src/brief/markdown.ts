// The brief as Markdown for a pull request or a ticket. A finding whose quote was not found says so there too.

import type { ReleaseRange } from '../../shared/contract.ts';
import type { CheckedBrief, Coverage } from './briefTools.ts';

// Text on one line, with the characters that would open a link, an image or an HTML tag escaped.
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim().replace(/[[\]<>\\]/g, '\\$&');

export function briefMarkdown(brief: CheckedBrief, range: ReleaseRange, coverage: Coverage): string {
  const name = range.track || range.repo;
  const findings = brief.findings.map(({ title, impact, relevance, action, quote, check, sourceId }) => [
    `### ${oneLine(title)}`,
    '',
    `${impact}, ${relevance.replaceAll('-', ' ')}. ${oneLine(action)}`,
    '',
    `> ${oneLine(quote)}`,
    '',
    check.ok ? `Source: [${oneLine(check.title)}](${check.url})` : `**Quote not verified** (${sourceId}): ${check.reason}`,
  ].join('\n'));
  const notChecked = brief.notChecked.length > 0
    ? ['## Not checked', '', ...brief.notChecked.map((item) => `- ${oneLine(item)}`)].join('\n')
    : '';
  return [
    `## ${name} ${range.from} to ${range.to}`,
    oneLine(brief.summary),
    `Release notes read in full: ${coverage.complete} of ${coverage.releases}. Written by an AI model; quotes were matched against the notes.`,
    ...findings,
    notChecked,
  ].filter(Boolean).join('\n\n') + '\n';
}
