import { useState } from 'react';
import type { FormEvent } from 'react';
import { repoFrom } from '../releases.ts';
import type { UpgradeQuery } from '../releases.ts';

interface Props {
  initial: UpgradeQuery | null;
  loading: boolean;
  onSubmit: (query: UpgradeQuery) => void;
}

export function UpgradeForm({ initial, loading, onSubmit }: Props) {
  const [repo, setRepo] = useState(initial?.repo ?? '');
  const [from, setFrom] = useState(initial?.from ?? '');
  const [to, setTo] = useState(initial?.to ?? '');
  const [repoError, setRepoError] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const name = repoFrom(repo);
    setRepoError(name === null);
    if (name) {
      setRepo(name);
      onSubmit({ repo: name, from: from.trim(), to: to.trim() });
    }
  };

  return (
    <form className="upgrade-form" onSubmit={submit}>
      <label className="wide">
        GitHub repository
        <input value={repo} onChange={(event) => setRepo(event.target.value)} placeholder="colinhacks/zod" required
          autoCapitalize="none" spellCheck={false} aria-invalid={repoError}
          aria-describedby={repoError ? 'repo-error' : undefined} />
      </label>
      <label>
        Your version
        <input value={from} onChange={(event) => setFrom(event.target.value)} placeholder="3.25.0" required
          maxLength={100} spellCheck={false} />
      </label>
      <label>
        Target version
        <input value={to} onChange={(event) => setTo(event.target.value)} placeholder="4.0.0" required
          maxLength={100} spellCheck={false} />
      </label>
      <button type="submit" disabled={loading}>Find releases</button>
      {repoError && (
        <p id="repo-error" className="field-error" role="alert">
          Give a GitHub repository as owner/name, or paste its address.
        </p>
      )}
    </form>
  );
}
