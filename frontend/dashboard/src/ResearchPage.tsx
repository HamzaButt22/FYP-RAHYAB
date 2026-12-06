// D-08 panel labelling (FR-79): a counsellor or teacher ranks the top 3 paths for blinded vignettes (no name,
// no gender), one at a time; saving again replaces their ranking. And the research export (FR-85): one
// download for researchers. Design: design/screens/D-08-counsellor-panel-labelling.html. Data: /research/*.

import { useState, type FormEvent } from 'react';

import { ApiError, rankProblem, research, type Vignette } from './api';
import { useI18n } from './i18n';
import { Status, useLoad } from './load';
import { useSession } from './session';

const TYPES = ['R', 'I', 'A', 'S', 'E', 'C'] as const;
const PLACES = [0, 1, 2] as const;

export function PanelPage() {
  const { t } = useI18n();
  const [list, retry] = useLoad(research.vignettes, 'panel');
  return (
    <>
      <header className="head">
        <h1 className="h1">{t('panel.title')}</h1>
      </header>
      {list.status !== 'ok' ? <Status state={list} retry={retry} /> : <Labelling vignettes={list.data} />}
    </>
  );
}

function Labelling({ vignettes }: { vignettes: Vignette[] }) {
  const { t } = useI18n();
  const { me, signedOut } = useSession();
  const [saved, setSaved] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(vignettes.flatMap((v) => (v.ranked_streams ? [[v.id, v.ranked_streams]] : [])))
  );
  const firstOpen = vignettes.findIndex((v) => !v.ranked_streams);
  const [index, setIndex] = useState(firstOpen === -1 ? 0 : firstOpen);
  const v = vignettes[index];
  const [ranked, setRanked] = useState<string[]>(saved[v?.id] ?? ['', '', '']);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!v) return <p className="card notice">{t('panel.none')}</p>;

  const go = (next: number) => {
    const target = vignettes[next];
    setIndex(next);
    setRanked(saved[target.id] ?? ['', '', '']);
    setError(null);
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    const problem = rankProblem(ranked);
    if (problem) {
      setError(t(`panel.errors.${problem}`));
      return;
    }
    setBusy(true);
    try {
      await research.label(v.id, ranked, me.csrf_token);
      setSaved((s) => ({ ...s, [v.id]: ranked }));
      if (index + 1 < vignettes.length) go(index + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) signedOut();
      else setError(t('panel.errors.save'));
    } finally {
      setBusy(false);
    }
  }

  const done = Object.keys(saved).length;
  return (
    <>
      {v.synthetic ? <p className="card notice">{t('panel.synthetic')}</p> : null}
      <p className="muted">
        {t('panel.progress', { n: index + 1, total: vignettes.length })} · {t('panel.done', { done })}
      </p>
      <section className="card section" aria-labelledby="vignette-title">
        <h2 id="vignette-title" className="h2">
          {t('panel.profile')}
        </h2>
        <p>{[t('panel.class', { grade: v.grade }), v.current_group, v.board].filter(Boolean).join(' · ')}</p>
        <h3 className="h3">{t('panel.interests')}</h3>
        <ul>
          {TYPES.map((type) => (
            <li key={type}>{t('panel.score', { type: t(`interest.${type}`), score: v.riasec[type] })}</li>
          ))}
        </ul>
        <h3 className="h3">{t('panel.abilities')}</h3>
        <ul>
          {Object.entries(v.abilities).map(([family, band]) => (
            <li key={family}>{t('panel.ability', { family: t(`panel.family.${family}`), band: t(`panel.band.${band}`) })}</li>
          ))}
        </ul>
      </section>
      <section className="card section" aria-labelledby="rank-title">
        <h2 id="rank-title" className="h2">
          {t('panel.rankTitle')}
        </h2>
        <form className="form" onSubmit={save} noValidate>
          {PLACES.map((place) => (
            <div key={place}>
              <label htmlFor={`rank-${place}`}>{t(`panel.place.${place}`)}</label>
              <select
                id={`rank-${place}`}
                value={ranked[place]}
                onChange={(e) => {
                  setRanked((r) => r.map((x, i) => (i === place ? e.target.value : x)));
                  setError(null);
                }}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'rank-error' : undefined}
              >
                <option value="">{t('panel.choose')}</option>
                {v.options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
          ))}
          {error ? (
            <p id="rank-error" className="field-error" role="alert">
              {error}
            </p>
          ) : null}
          {saved[v.id] ? <p className="muted small">{t('panel.saved')}</p> : null}
          <div className="form-row">
            <button type="button" className="btn secondary" disabled={index === 0} onClick={() => go(index - 1)}>
              {t('panel.previous')}
            </button>
            <button type="submit" className="btn primary" disabled={busy}>
              {index + 1 < vignettes.length ? t('panel.saveNext') : t('panel.save')}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}

export function ResearchPage() {
  const { t } = useI18n();
  return (
    <>
      <header className="head">
        <h1 className="h1">{t('research.title')}</h1>
      </header>
      <section className="card section" aria-labelledby="export-title">
        <h2 id="export-title" className="h2">
          {t('research.exportTitle')}
        </h2>
        <p>{t('research.exportBody')}</p>
        <p className="muted small">{t('research.logged')}</p>
        <a className="btn primary" href={research.exportUrl()} download>
          {t('research.download')}
        </a>
      </section>
    </>
  );
}
