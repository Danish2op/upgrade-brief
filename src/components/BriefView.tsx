import { useState } from 'react';
import type { Impact, ReleaseRange } from '../../shared/contract.ts';
import type { CheckedFinding, Draft } from '../brief/briefTools.ts';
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
      <p><span className="meta">Model's advice, not checked:</span> {action}</p>
      <blockquote>{quote}</blockquote>
      {check.ok
        ? (
          <>
            {check.context.length > 0 && (
              <div className="context">
                <p className="meta">{check.context.length === 1 ? 'Where it stands in the notes:' : 'The places it stands in:'}</p>
                {check.context.map((passage) => <p key={passage}>{passage}</p>)}
              </div>
            )}
            <p className="meta">Quote found in <a href={check.url} target="_blank" rel="noreferrer">{check.title}</a></p>
          </>
        )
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

interface Props extends Draft {
  range: ReleaseRange;
  // Whether the page accepted the brief. The last draft of a run that ended early is shown as one.
  finished: boolean;
}

export function BriefView({ brief, coverage, range, finished }: Props) {
  const verified = brief.findings.filter(({ check }) => check.ok).length;
  return (
    <section aria-labelledby="brief-title">
      <div className="section-head">
        <h2 id="brief-title">{finished ? 'Brief' : 'Unfinished draft'}</h2>
        <CopyButton text={briefMarkdown(brief, range, coverage, finished)} />
      </div>
      {!finished && (
        <p className="unverified">
          The run ended before the model handed in a brief that passed the check. Findings may be missing, and a quote
          that was not found is marked below.
        </p>
      )}
      <p>{brief.summary}</p>
      <p className="note">
        The model read {coverage.complete} of {coverage.releases} releases in full.{' '}
        {brief.findings.length > 0 && `${verified} of ${brief.findings.length} quotes were found in the release notes and issues it opened. `}
        A matching quote shows where a finding comes from. The titles and the advice are the model's own words and can
        be wrong, so check them against the project's migration guide.
      </p>
      {coverage.unread.length > 0 && (
        <details>
          <summary>Not read in full: {coverage.unread.length === 1 ? '1 release' : `${coverage.unread.length} releases`}</summary>
          <p>{coverage.unread.join(', ')}</p>
        </details>
      )}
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
