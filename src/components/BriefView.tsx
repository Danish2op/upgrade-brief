import { useState } from 'react';
import type { Impact, ReleaseRange } from '../../shared/contract.ts';
import type { CheckedBrief, CheckedFinding, Coverage } from '../brief/briefTools.ts';
import { briefMarkdown } from '../brief/markdown.ts';

const IMPACT_WORDS: Record<Impact, string> = {
  breaking: 'Breaking', deprecation: 'Deprecated', behavior: 'Behavior change', security: 'Security',
};
const RELEVANCE_WORDS = {
  'affects-you': 'affects you', 'may-affect-you': 'may affect you', unlikely: 'unlikely to affect you',
};

function FindingItem({ finding }: { finding: CheckedFinding }) {
  const { title, impact, relevance, action, quote, check } = finding;
  return (
    <li className="finding">
      <p className="meta"><span className={`impact ${impact}`}>{IMPACT_WORDS[impact]}</span>, {RELEVANCE_WORDS[relevance]}</p>
      <h3>{title}</h3>
      <p>{action}</p>
      <blockquote>{quote}</blockquote>
      {check.ok
        ? <p className="meta">Quote found in <a href={check.url} target="_blank" rel="noreferrer">{check.title}</a></p>
        : (
          <p className="unverified">
            Quote not verified: {check.reason}.{' '}
            {check.url && <a href={check.url} target="_blank" rel="noreferrer">Open the source</a>}
          </p>
        )}
    </li>
  );
}

function CopyButton({ text }: { text: string }) {
  const [label, setLabel] = useState('Copy as Markdown');
  const copy = () => navigator.clipboard.writeText(text).then(() => setLabel('Copied'), () => setLabel('Copy failed'));
  return <button type="button" className="secondary" onClick={() => void copy()}>{label}</button>;
}

interface Props {
  brief: CheckedBrief;
  coverage: Coverage;
  range: ReleaseRange;
}

export function BriefView({ brief, coverage, range }: Props) {
  const verified = brief.findings.filter(({ check }) => check.ok).length;
  return (
    <section aria-labelledby="brief-title">
      <div className="section-head">
        <h2 id="brief-title">Brief</h2>
        <CopyButton text={briefMarkdown(brief, range, coverage)} />
      </div>
      <p>{brief.summary}</p>
      <p className="note">
        The model read {coverage.complete} of {coverage.releases} releases in full.{' '}
        {brief.findings.length > 0 && `${verified} of ${brief.findings.length} quotes were found in the notes, formatting aside. `}
        A matching quote shows where a finding comes from, not that the model read it right.
      </p>
      <ul className="findings">
        {brief.findings.map((finding, index) => <FindingItem key={index} finding={finding} />)}
      </ul>
      {brief.notChecked.length > 0 && (
        <>
          <h3>Not checked</h3>
          <ul>{brief.notChecked.map((item, index) => <li key={index}>{item}</li>)}</ul>
        </>
      )}
    </section>
  );
}
