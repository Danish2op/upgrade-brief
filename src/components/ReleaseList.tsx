import type { ReleaseRange } from '../../shared/contract.ts';

const SHOWN = 8;
const date = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });

interface Props {
  range: ReleaseRange;
  onTrack: (track: string) => void;
}

function lengthOf(characters: number): string {
  if (characters === 0) {
    return 'no notes';
  }
  return characters < 1_000 ? `${characters} characters` : `${Math.round(characters / 1_000)}k characters`;
}

export function ReleaseList({ range, onTrack }: Props) {
  const { releases, tracks, track, warnings, from, to } = range;
  const row = ({ tag, version, url, name, publishedAt, characters }: (typeof releases)[number]) => (
    <li key={tag}>
      <a href={url} target="_blank" rel="noreferrer">{tag}</a>
      <span className="release-name">{name === tag || name === version ? '' : name}</span>
      <span className="meta">
        {publishedAt ? `${date.format(new Date(publishedAt))}, ` : ''}{lengthOf(characters)}
      </span>
    </li>
  );
  return (
    <section aria-labelledby="releases-title">
      <div className="section-head">
        <h2 id="releases-title">
          {releases.length === 1 ? '1 release' : `${releases.length} releases`} after {from}, up to {to}
        </h2>
        {tracks.length > 1 && (
          <label className="track">
            Package
            <select value={track} onChange={(event) => onTrack(event.target.value)}>
              {!tracks.includes(track) && <option value={track}>{track || '(plain version tags)'}</option>}
              {tracks.map((name) => <option key={name} value={name}>{name || '(plain version tags)'}</option>)}
            </select>
          </label>
        )}
      </div>
      {warnings.map((warning) => <p key={warning} className="note">{warning}</p>)}
      {releases.length === 0 && (
        <p>
          GitHub lists no release in this range. The project may publish its notes elsewhere, such as a CHANGELOG file,
          which this page does not read.
        </p>
      )}
      <ul className="releases">{releases.slice(0, SHOWN).map(row)}</ul>
      {releases.length > SHOWN && (
        <details>
          <summary>{releases.length - SHOWN} more</summary>
          <ul className="releases">{releases.slice(SHOWN).map(row)}</ul>
        </details>
      )}
    </section>
  );
}
