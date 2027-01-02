// Running one class (FR-116 to FR-126): who joined and the families' OK (D-15), game progress (D-16), results for
// parents (D-17) and the class code with its settings (D-18). The API (routers/class_hub.py) decides who may see
// and do what; these pages only offer it.
//
// The lists refresh by themselves every REFRESH_MS while the page is visible and no form is open, so a parent's
// answer shows up without pressing anything.

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

import {
  ApiError,
  GAME_IDS,
  contactProblem,
  hub,
  routeHash,
  who,
  type ChannelState,
  type ClassPage,
  type Enrolled,
  type HubOptions,
  type MessageState,
  type Relation,
  type ResultRow,
  type SendResult,
} from './api';
import { useI18n } from './i18n';
import { Status, useLoad, type Load } from './load';
import { Confirm, EmailPopup } from './Scene';
import { useChange } from './SchoolPage';

const REFRESH_MS = 8000;

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** useLoad that loads again on its own while the page is visible and `paused` is false. */
function useLive<T>(load: () => Promise<T>, key: string, paused = false): [Load<T>, () => void] {
  const [state, retry] = useLoad(load, key);
  const again = useRef(retry);
  again.current = retry;
  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') again.current();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [paused, key]);
  return [state, retry];
}

function Head({ classId, page, children }: { classId: string; page: ClassPage; children?: ReactNode }) {
  const { t } = useI18n();
  const [settings] = useLoad(() => hub.settings(classId), `settings:${classId}`);
  return (
    <>
      <header className="head">
        <div>
          <p className="muted">{settings.status === 'ok' ? `${settings.data.school} · ${t('roster.title', { name: settings.data.name })}` : '\u00a0'}</p>
          <h1 className="h1">{t(`hub.${page}.title`)}</h1>
        </div>
        {children ? <div className="actions">{children}</div> : null}
      </header>
    </>
  );
}

function Notice({ text, error = false }: { text: string | null; error?: boolean }) {
  return text ? (
    <p className={error ? 'field-error' : 'card notice'} role={error ? 'alert' : 'status'}>
      {text}
    </p>
  ) : null;
}

function MessageCell({ message }: { message: MessageState | null }) {
  const { t } = useI18n();
  if (!message) return <>—</>;
  const bad = ['failed', 'not_configured', 'dev_log'].includes(message.status);
  return (
    <span className={bad ? 'chip warn' : 'chip'} title={message.error ?? undefined}>
      {t(`hub.message.${message.status}`, { channel: t(`hub.channel.${message.channel}`) })}
    </span>
  );
}

/** Says plainly when emails cannot really reach a parent. */
function ChannelNote({ channels }: { channels: ChannelState[] }) {
  const { t } = useI18n();
  if (!channels.some((c) => c.configured)) return <p className="card notice" role="note">{t('hub.channels.none')}</p>;
  if (channels.some((c) => c.test_only)) return <p className="card notice" role="note">{t('hub.channels.test')}</p>;
  return null;
}

// --------------------------------------------------------------------------------- D-15 students and consent
type Panel = { kind: 'ask'; student: Enrolled | null } | { kind: 'contact' | 'identity' | 'history'; student: Enrolled } | { kind: 'confirm'; student: Enrolled; action: 'stop' | 'takeBack' };

export function ConsentPage({ classId }: { classId: string }) {
  const { t } = useI18n();
  const change = useChange();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [options, retryOptions] = useLoad(hub.options, 'options');
  const [list, retry] = useLive(() => hub.students(classId), `students:${classId}`, panel !== null);

  function done(text: string | null, error: string | null = null) {
    setPanel(null);
    setNotice(text);
    setProblem(error);
    retry();
  }
  /** No email, nothing to send to: say so and open the box where it is added. */
  function askFor(s: Enrolled) {
    setNotice(null);
    setProblem(s.email_hint ? null : t('hub.ask.noEmail', { name: who(s) }));
    setPanel({ kind: s.email_hint ? 'ask' : 'contact', student: s });
  }
  async function resend(s: Enrolled) {
    if (!s.email_hint) return askFor(s);
    const result = await change((csrf) => hub.resendRequest(s.request_id ?? '', csrf));
    if (!('ok' in result)) done(null, t(result.error === 'rate_limited' ? 'hub.tooMany' : 'hub.failed'));
    else if (result.ok.shared) done(t('hub.students.sentAgain', { name: who(s) }));
    else done(null, t('hub.ask.noEmail', { name: who(s) }));
  }
  async function close(s: Enrolled, action: 'stop' | 'takeBack') {
    const result = await change((csrf) => hub.revokeRequest(s.request_id ?? '', csrf));
    if ('ok' in result) done(t(`hub.students.${action}Done`, { name: who(s) }));
    else done(null, t('hub.failed'));
  }

  return (
    <>
      <Head classId={classId} page="students">
        <button type="button" className="btn primary" disabled={options.status !== 'ok'} onClick={() => setPanel({ kind: 'ask', student: null })}>
          {t('hub.students.askAll')}
        </button>
      </Head>
      {options.status === 'ok' ? <ChannelNote channels={options.data.channels} /> : <Status state={options} retry={retryOptions} />}
      <Notice text={notice} />
      <Notice text={problem} error />
      {panel?.kind === 'ask' && options.status === 'ok' ? (
        <AskPanel classId={classId} student={panel.student} onClose={() => setPanel(null)} onDone={done} />
      ) : null}
      {panel?.kind === 'contact' ? <ContactPanel student={panel.student} onClose={() => setPanel(null)} onDone={done} /> : null}
      {panel?.kind === 'identity' ? <IdentityPanel student={panel.student} onClose={() => setPanel(null)} onDone={done} /> : null}
      {panel?.kind === 'history' ? <HistoryPanel student={panel.student} onClose={() => setPanel(null)} /> : null}
      {panel?.kind === 'confirm' ? (
        <Confirm
          text={t(`hub.students.${panel.action}Ask`, { name: who(panel.student) })}
          onYes={() => close(panel.student, panel.action)}
          onNo={() => setPanel(null)}
        />
      ) : null}
      {list.status !== 'ok' ? (
        <Status state={list} retry={retry} />
      ) : list.data.students.length === 0 ? (
        <p className="card notice">{t('hub.students.empty')}</p>
      ) : (
        <>
          <p className="actions" aria-label={t('hub.students.counts')}>
            {Object.entries(list.data.counts).map(([status, n]) => (
              <span key={status} className="chip">
                {t(`hub.consent.${status}`)}: {n}
              </span>
            ))}
          </p>
          <div className="card table-card">
            <div className="table-scroll">
              <table className="tbl compact">
                <caption className="sr-only">{t('hub.students.caption')}</caption>
                <thead>
                  <tr>
                    {(['roll', 'name', 'consent', 'asked', 'answered', 'message', 'contact'] as const).map((c) => (
                      <th key={c} scope="col">
                        {t(`hub.col.${c}`)}
                      </th>
                    ))}
                    <th scope="col">
                      <span className="sr-only">{t('hub.col.actions')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.students.map((s) => (
                    <tr key={s.student_id}>
                      <td>{s.roll_number ?? '—'}</td>
                      <td className="nickname">{who(s)}</td>
                      <td>
                        <span className={s.consent === 'approved' ? 'chip' : 'chip warn'}>{t(`hub.consent.${s.consent}`)}</span>
                      </td>
                      <td>{when(s.requested_at)}</td>
                      <td>{when(s.responded_at)}</td>
                      <td className="narrow">
                        <MessageCell message={s.message} />
                      </td>
                      <td className="narrow">{s.email_hint ?? <span className="chip warn">{t('hub.students.noContact')}</span>}</td>
                      <td>
                        <div className="row-actions">
                          <RowButton label={t(s.email_hint ? 'hub.students.changeContact' : 'hub.students.addContact')} name={who(s)} onClick={() => setPanel({ kind: 'contact', student: s })} />
                          {s.consent === 'pending' ? (
                            <>
                              <RowButton label={t('hub.students.sendAgain')} name={who(s)} onClick={() => void resend(s)} />
                              <RowButton label={t('hub.students.stop')} name={who(s)} onClick={() => setPanel({ kind: 'confirm', student: s, action: 'stop' })} />
                            </>
                          ) : s.consent === 'approved' ? (
                            (s.consent_method === 'parent_link' || s.consent_method === 'otp') && s.request_id ? (
                              <RowButton label={t('hub.students.takeBack')} name={who(s)} onClick={() => setPanel({ kind: 'confirm', student: s, action: 'takeBack' })} />
                            ) : null
                          ) : (
                            <RowButton label={t('hub.students.ask')} name={who(s)} onClick={() => askFor(s)} />
                          )}
                          <RowButton label={t('hub.students.fixName')} name={who(s)} onClick={() => setPanel({ kind: 'identity', student: s })} />
                          <RowButton label={t('hub.students.history')} name={who(s)} onClick={() => setPanel({ kind: 'history', student: s })} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  );
}

function RowButton({ label, name, onClick }: { label: string; name: string; onClick: () => void }) {
  return (
    <button type="button" className="btn secondary small-btn" aria-label={`${label}: ${name}`} onClick={onClick}>
      {label}
    </button>
  );
}

function AskPanel({ classId, student, onClose, onDone }: { classId: string; student: Enrolled | null; onClose: () => void; onDone: (text: string | null, error?: string | null) => void }) {
  const { t } = useI18n();
  const change = useChange();
  const [template, retry] = useLoad(hub.template, 'consent-template');
  const [edited, setEdited] = useState<{ purpose?: string; terms?: string; days?: number }>({});
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (template.status !== 'ok') return <Status state={template} retry={retry} />;
  const form = { ...template.data, ...edited };

  async function send(e: FormEvent) {
    e.preventDefault();
    if (form.purpose.trim().length < 3 || form.terms.trim().length < 20) return setError(t('hub.ask.short'));
    setBusy(true);
    setError(null);
    const result = await change((csrf) =>
      hub.ask(classId, { student_ids: student ? [student.student_id] : null, purpose: form.purpose, terms: form.terms, days: form.days }, csrf),
    );
    setBusy(false);
    if (!('ok' in result)) return setError(t(result.error === 'rate_limited' ? 'hub.tooMany' : 'hub.failed'));
    const count = (why: string) => result.ok.students.filter((s) => s.result === why).length;
    const skipped = (['pending', 'has_consent'] as const).filter((why) => count(why) > 0).map((why) => `${t(`hub.ask.result.${why}`)} (${count(why)})`);
    const missing = count('no_email');
    const sent = result.ok.asked || skipped.length ? [t('hub.ask.done', { n: result.ok.asked }), ...skipped].join(' ') : null;
    onDone(sent, missing === 0 ? null : student ? t('hub.ask.noEmail', { name: who(student) }) : t(missing === 1 ? 'hub.ask.noEmailOne' : 'hub.ask.noEmailMany', { n: missing }));
  }

  return (
    <form className="form card section" onSubmit={send} noValidate aria-labelledby="ask-title">
      <h2 id="ask-title" className="h2">
        {student ? t('hub.ask.titleOne', { name: who(student) }) : t('hub.ask.titleAll')}
      </h2>
      <p className="muted small">{t('hub.ask.help')}</p>
      <label htmlFor="ask-purpose">{t('hub.ask.purpose')}</label>
      <input id="ask-purpose" maxLength={200} value={form.purpose} onChange={(e) => setEdited({ ...edited, purpose: e.target.value })} />
      <label htmlFor="ask-terms">{t('hub.ask.terms')}</label>
      <textarea id="ask-terms" rows={9} maxLength={4000} value={form.terms} onChange={(e) => setEdited({ ...edited, terms: e.target.value })} />
      <label htmlFor="ask-days">{t('hub.ask.days')}</label>
      <select id="ask-days" value={form.days} onChange={(e) => setEdited({ ...edited, days: Number(e.target.value) })}>
        {[3, 7, 14, 30].map((n) => (
          <option key={n} value={n}>
            {t('dash.days', { n })}
          </option>
        ))}
      </select>
      {preview ? (
        <section className="card notice preview" aria-label={t('hub.ask.preview')}>
          <p className="h3">{form.purpose}</p>
          <p className="muted">{t('hub.ask.previewFacts')}</p>
          {form.terms.split('\n\n').map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          <p className="muted small">{t('hub.ask.previewFixed')}</p>
        </section>
      ) : null}
      {error ? <Notice text={error} error /> : null}
      <div className="actions">
        <button className="btn primary" type="submit" disabled={busy} aria-busy={busy}>
          {t('hub.ask.send')}
        </button>
        <button className="btn secondary" type="button" aria-expanded={preview} onClick={() => setPreview(!preview)}>
          {t(preview ? 'hub.ask.hidePreview' : 'hub.ask.preview')}
        </button>
        <button className="btn secondary" type="button" onClick={onClose}>
          {t('school.close')}
        </button>
      </div>
    </form>
  );
}

function ContactPanel({ student, onClose, onDone }: { student: Enrolled; onClose: () => void; onDone: (text: string) => void }) {
  const { t } = useI18n();
  const change = useChange();
  const [relation, setRelation] = useState<Relation>((student.contact_relation as Relation | null) ?? 'mother');
  const [email, setEmail] = useState('');
  const [popup, setPopup] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function refuse(key: string) {
    setError(t(key));
    setPopup(t(key));
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const problem = contactProblem(email);
    if (problem) return refuse(`hub.contact.${problem}`);
    const result = await change((csrf) => hub.saveContact(student.student_id, { relation, email: email.trim() }, csrf));
    if ('ok' in result) onDone(t('hub.contact.saved', { name: who(student) }));
    else if (result.fields?.email) refuse(result.fields.email === 'taken' ? 'hub.contact.taken' : 'hub.contact.emailError');
    else setError(t('hub.failed'));
  }
  return (
    <form className="form card section" onSubmit={save} noValidate aria-labelledby="contact-title">
      <EmailPopup text={popup} onClose={() => setPopup(null)} />
      <h2 id="contact-title" className="h2">
        {t('hub.contact.title', { name: who(student) })}
      </h2>
      <p className="muted small">{t('hub.contact.help')}</p>
      <label htmlFor="contact-relation">{t('hub.contact.relation')}</label>
      <select id="contact-relation" value={relation} onChange={(e) => setRelation(e.target.value as Relation)}>
        {(['mother', 'father', 'guardian'] as const).map((r) => (
          <option key={r} value={r}>
            {t(`hub.contact.${r}`)}
          </option>
        ))}
      </select>
      <label htmlFor="contact-email">{t('hub.contact.email')}</label>
      <input id="contact-email" type="email" autoComplete="off" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
      {error ? <Notice text={error} error /> : null}
      <div className="actions">
        <button className="btn primary" type="submit">
          {t('hub.contact.save')}
        </button>
        <button className="btn secondary" type="button" onClick={onClose}>
          {t('school.close')}
        </button>
      </div>
    </form>
  );
}

function IdentityPanel({ student, onClose, onDone }: { student: Enrolled; onClose: () => void; onDone: (text: string) => void }) {
  const { t } = useI18n();
  const change = useChange();
  const [name, setName] = useState(student.name ?? '');
  const [roll, setRoll] = useState(student.roll_number ?? '');
  const [error, setError] = useState<string | null>(null);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !roll.trim()) return setError(t('hub.identity.missing'));
    const result = await change((csrf) => hub.saveIdentity(student.student_id, { name: name.trim(), roll_number: roll.trim() }, csrf));
    if ('ok' in result) onDone(t('hub.identity.saved'));
    else setError(t(result.fields?.roll_number === 'taken' ? 'hub.identity.taken' : result.fields ? 'hub.identity.invalid' : 'dash.error'));
  }
  return (
    <form className="form card section" onSubmit={save} noValidate aria-labelledby="identity-title">
      <h2 id="identity-title" className="h2">
        {t('hub.identity.title', { name: who(student) })}
      </h2>
      <label htmlFor="identity-name">{t('hub.col.name')}</label>
      <input id="identity-name" autoComplete="off" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      <label htmlFor="identity-roll">{t('hub.col.roll')}</label>
      <input id="identity-roll" autoComplete="off" maxLength={12} value={roll} onChange={(e) => setRoll(e.target.value)} />
      {error ? <Notice text={error} error /> : null}
      <div className="actions">
        <button className="btn primary" type="submit">
          {t('hub.identity.save')}
        </button>
        <button className="btn secondary" type="button" onClick={onClose}>
          {t('school.close')}
        </button>
      </div>
    </form>
  );
}

function HistoryPanel({ student, onClose }: { student: Enrolled; onClose: () => void }) {
  const { t } = useI18n();
  const [history, retry] = useLoad(() => hub.history(student.student_id), `history:${student.student_id}`);
  return (
    <section className="card section" aria-labelledby="history-title">
      <h2 id="history-title" className="h2">
        {t('hub.history.title', { name: who(student) })}
      </h2>
      {history.status !== 'ok' ? (
        <Status state={history} retry={retry} />
      ) : (
        <>
          <h3 className="h3">{t('hub.history.requests')}</h3>
          <ul className="paths">
            {history.data.requests.length === 0 ? <li className="muted">{t('hub.history.none')}</li> : null}
            {history.data.requests.map((r) => (
              <li key={r.id}>
                <span>
                  {when(r.requested_at)}: {r.purpose}
                  {r.responded_at ? ` · ${t('hub.history.answered', { date: when(r.responded_at), relation: t(`hub.contact.${r.relation ?? 'guardian'}`) })}` : ''}
                </span>
                <span className="chip">{t(`hub.consent.${r.status}`)}</span>
              </li>
            ))}
          </ul>
          <h3 className="h3">{t('hub.history.messages')}</h3>
          <ul className="paths">
            {history.data.messages.length === 0 ? <li className="muted">{t('hub.history.none')}</li> : null}
            {history.data.messages.map((m, i) => (
              <li key={i}>
                <span>
                  {when(m.at)}: {t(`hub.kind.${m.kind}`)}
                  {m.attempts > 1 ? ` · ${t('hub.history.tries', { n: m.attempts })}` : ''}
                </span>
                <MessageCell message={m} />
              </li>
            ))}
          </ul>
        </>
      )}
      <button className="btn secondary" type="button" onClick={onClose}>
        {t('school.close')}
      </button>
    </section>
  );
}

// -------------------------------------------------------------------------------------------- D-16 progress
function Bar({ value, label }: { value: number; label: string }) {
  return (
    <span className="bar-cell">
      <progress className="meter" max={100} value={value} aria-label={label} />
      <span>{value}%</span>
    </span>
  );
}

export function ProgressPage({ classId }: { classId: string }) {
  const { t } = useI18n();
  const [state, retry] = useLive(() => hub.progress(classId), `progress:${classId}`);
  return (
    <>
      <Head classId={classId} page="progress" />
      {state.status !== 'ok' ? (
        <Status state={state} retry={retry} />
      ) : (
        <>
          <section className="stats" aria-label={t('hub.progress.overview')}>
            {state.data.totals.map((g) => (
              <div key={g.game_id} className="card">
                <span className="muted">{g.name}</span>
                <span className="stat">
                  {g.completed} / {state.data.students.length}
                </span>
                <span className="muted small">
                  {t('hub.progress.split', { playing: g.in_progress, skipped: g.skipped, notStarted: g.not_started })}
                </span>
              </div>
            ))}
            <div className="card">
              <span className="muted">{t('hub.progress.all')}</span>
              <span className="stat">
                {state.data.all_completed} / {state.data.students.length}
              </span>
            </div>
          </section>
          {state.data.waiting_for_consent > 0 ? (
            <p className="card notice" role="note">
              {t('hub.progress.waiting', { n: state.data.waiting_for_consent })}
            </p>
          ) : null}
          {state.data.students.length === 0 ? (
            <p className="card notice">{t('hub.progress.empty')}</p>
          ) : (
            <div className="card table-card">
              <div className="table-scroll">
                <table className="tbl compact">
                  <caption className="sr-only">{t('hub.progress.caption')}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t('hub.col.roll')}</th>
                      <th scope="col">{t('hub.col.name')}</th>
                      <th scope="col">{t('hub.col.class')}</th>
                      {GAME_IDS.map((g, i) => (
                        <th key={g} scope="col">
                          {t('hub.col.game', { n: i + 1, name: t(`hub.game.${g}`) })}
                        </th>
                      ))}
                      <th scope="col">{t('hub.col.overall')}</th>
                      <th scope="col">{t('hub.col.now')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.data.students.map((s) => (
                      <tr key={s.student_id}>
                        <td>{s.roll_number ?? '—'}</td>
                        <td>
                          <a className="nickname" href={routeHash({ page: 'student', id: s.student_id, classId })}>
                            {who(s)}
                          </a>
                        </td>
                        <td>{s.class_name}</td>
                        {s.games.map((g) => (
                          <td key={g.game_id}>
                            <Bar value={g.percent} label={`${who(s)}, ${t(`hub.game.${g.game_id}`)}`} />
                            <span className="muted small">{t(`hub.status.${g.status}`)}</span>
                          </td>
                        ))}
                        <td>
                          <Bar value={s.overall_percent} label={`${who(s)}, ${t('hub.col.overall')}`} />
                        </td>
                        <td>{s.current_game ? t(`hub.game.${s.current_game}`) : s.recorded ? '—' : t('hub.progress.oldApp')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}

// --------------------------------------------------------------------------------------------- D-17 results
export function ResultsPage({ classId }: { classId: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState<string | null>(null);
  const [sharing, setSharing] = useState<ResultRow | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const shareNow = useShare();
  const [options] = useLoad(hub.options, 'options');
  const [rows, retry] = useLive(() => hub.results(classId), `results:${classId}`, open !== null || sharing !== null);
  return (
    <>
      <Head classId={classId} page="results" />
      <p className="muted">{t('hub.results.help')}</p>
      {options.status === 'ok' ? <ChannelNote channels={options.data.channels} /> : null}
      {notice ? <Notice text={notice.text} error={notice.error} /> : null}
      {open ? (
        <ReviewPanel
          key={open}
          releaseId={open}
          onClose={() => setOpen(null)}
          onDone={(text, error) => {
            setOpen(null);
            setNotice({ text, error });
            retry();
          }}
        />
      ) : null}
      {sharing ? (
        <Confirm
          text={t('hub.results.shareAsk', { name: who(sharing) })}
          onYes={async () => {
            setNotice(await shareNow(sharing));
            setSharing(null);
            retry();
          }}
          onNo={() => setSharing(null)}
        />
      ) : null}
      {rows.status !== 'ok' ? (
        <Status state={rows} retry={retry} />
      ) : rows.data.length === 0 ? (
        <p className="card notice">{t('hub.results.empty')}</p>
      ) : (
        <div className="card table-card">
          <div className="table-scroll">
            <table className="tbl compact">
              <caption className="sr-only">{t('hub.results.caption')}</caption>
              <thead>
                <tr>
                  {(['roll', 'name', 'path', 'approval', 'shared', 'message', 'link'] as const).map((c) => (
                    <th key={c} scope="col">
                      {t(`hub.col.${c}`)}
                    </th>
                  ))}
                  <th scope="col">
                    <span className="sr-only">{t('hub.col.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.data.map((r) => (
                  <tr key={r.release_id}>
                    <td>{r.roll_number ?? '—'}</td>
                    <td className="nickname">{who(r)}</td>
                    <td>{r.top_path}</td>
                    <td>
                      <span className={r.shared_at ? 'chip' : 'chip warn'}>{approvalText(t, r)}</span>
                    </td>
                    <td>{when(r.shared_at)}</td>
                    <td>
                      <MessageCell message={r.message} />
                    </td>
                    <td>{r.link === 'live' && r.link_expires_at ? t('hub.results.until', { date: day(r.link_expires_at), n: r.views }) : t(`hub.results.link.${r.link}`)}</td>
                    <td>
                      <div className="row-actions">
                        <RowButton
                          label={t('hub.results.review')}
                          name={who(r)}
                          onClick={() => {
                            setNotice(null);
                            setSharing(null);
                            setOpen(r.release_id);
                          }}
                        />
                        <RowButton
                          label={t(r.shared_at ? 'hub.results.sendAgain' : 'hub.results.approve')}
                          name={who(r)}
                          onClick={() => {
                            setNotice(null);
                            setOpen(null);
                            setSharing(r);
                          }}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

function approvalText(t: (key: string) => string, r: ResultRow): string {
  if (r.status !== 'approved') return t(`hub.results.${r.status}`);
  return t(r.shared_at ? `hub.results.approved.${r.mode ?? 'teacher'}` : 'hub.results.unsent');
}

/** Sends the parent a private link to one result: the first time, or a fresh one (the old one stops). The server
 * refuses without the family's OK, before all games are completed, or when there is a newer result. */
function useShare(): (r: ResultRow) => Promise<{ text: string; error?: boolean }> {
  const { t } = useI18n();
  const change = useChange();
  return async (r) => {
    const first = r.status !== 'approved';
    const result = await change((csrf) => (first ? hub.approve(r.release_id, csrf) : hub.share(r.release_id, csrf)));
    const name = who(r);
    if (!('ok' in result))
      return { error: true, text: t(result.fields?.result ? `hub.results.problem.${result.fields.result}` : result.error === 'rate_limited' ? 'hub.tooMany' : 'dash.error') };
    if (!result.ok.shared) return { error: true, text: t('hub.results.noContact', { name }) };
    if (Object.values(result.ok.messages).every((s) => s === 'not_configured')) return { error: true, text: t('hub.results.notSent', { name }) };
    return { text: t(`hub.results.${first ? 'approve' : 'share'}Done`, { name }) };
  };
}

function ReviewPanel({ releaseId, onClose, onDone }: { releaseId: string; onClose: () => void; onDone: (text: string, error?: boolean) => void }) {
  const { t } = useI18n();
  const change = useChange();
  const [state, retry] = useLoad(() => hub.review(releaseId), `review:${releaseId}`);
  const [reason, setReason] = useState('');
  const shareNow = useShare();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (state.status !== 'ok') return <Status state={state} retry={retry} />;
  const r = state.data;

  async function send() {
    setBusy(true);
    const { text, error: failed } = await shareNow(r);
    setBusy(false);
    onDone(text, failed);
  }
  async function simple(run: (csrf: string) => Promise<void>, text: string) {
    setBusy(true);
    const result = await change(run);
    setBusy(false);
    if ('ok' in result) onDone(text);
    else setError(t('dash.error'));
  }

  return (
    <section className="card section" aria-labelledby="review-title">
      <h2 id="review-title" className="h2">
        {t('hub.results.reviewTitle', { name: who(r), roll: r.roll_number ?? '—' })}
      </h2>
      <p>
        <span className="chip">{t(`confidence.${r.confidence}`)}</span>
      </p>
      <h3 className="h3">{r.title}</h3>
      <ol className="paths">
        {r.cards.map((c) => (
          <li key={c.name} className="stacked">
            <b>
              {c.name} · {c.band}
            </b>
            {c.reasons.map((x) => (
              <span key={x}>{x}</span>
            ))}
            {c.notes.map((x) => (
              <span key={x} className="muted">
                {x}
              </span>
            ))}
            {c.plan_b ? <span className="muted">{t('hub.results.planB', { paths: c.plan_b })}</span> : null}
          </li>
        ))}
      </ol>
      {r.sections.map((s) => (
        <div key={s.title}>
          <h3 className="h3">{s.title}</h3>
          <ul className="paths">
            {s.items.map((item) => (
              <li key={item.name} className="stacked">
                {item.name ? <b>{item.name}</b> : null}
                {item.notes.map((x) => (
                  <span key={x}>{x}</span>
                ))}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <h3 className="h3">{t('hub.results.evidence')}</h3>
      <ul className="paths">
        {r.evidence.map((x) => (
          <li key={x}>{x}</li>
        ))}
        {r.games.map((g) => (
          <li key={g.game_id}>
            {t(`hub.game.${g.game_id}`)}: {t(`hub.status.${g.status}`)} ({g.percent}%)
          </li>
        ))}
      </ul>
      {r.problem ? <Notice text={t(`hub.results.problem.${r.problem}`)} error /> : null}
      {error ? <Notice text={error} error /> : null}
      {r.reason ? <p className="muted">{t('hub.results.reasonWas', { reason: r.reason })}</p> : null}
      {r.status !== 'approved' ? (
        <div className="form">
          <label htmlFor="reject-reason">{t('hub.results.reason')}</label>
          <input id="reject-reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      ) : null}
      <div className="actions">
        {r.status !== 'approved' ? (
          <>
            <button type="button" className="btn primary" disabled={busy || r.problem !== null} onClick={() => void send()}>
              {t('hub.results.approve')}
            </button>
            <button type="button" className="btn secondary" disabled={busy} onClick={() => void simple((csrf) => hub.reject(releaseId, reason.trim() || null, csrf), t('hub.results.rejectDone', { name: who(r) }))}>
              {t('hub.results.reject')}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn primary" disabled={busy || r.problem === 'superseded'} onClick={() => void send()}>
              {t('hub.results.sendAgain')}
            </button>
            {r.link === 'live' ? (
              <button type="button" className="btn secondary" disabled={busy} onClick={() => void simple((csrf) => hub.stopSharing(releaseId, csrf), t('hub.results.stopDone', { name: who(r) }))}>
                {t('hub.results.stop')}
              </button>
            ) : null}
          </>
        )}
        <button type="button" className="btn secondary" onClick={onClose}>
          {t('school.close')}
        </button>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------------------------ D-18 code and settings
export function ClassSettingsPage({ classId }: { classId: string }) {
  const { t } = useI18n();
  const change = useChange();
  const [state, retry] = useLoad(() => hub.settings(classId), `settings:${classId}`);
  const [code, setCode] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const failed = () => setNotice({ text: t('dash.error'), error: true });

  async function show() {
    try {
      const got = await hub.code(classId);
      if (got.class_code) setCode(got.class_code);
      else setNotice({ text: t('hub.settings.oldCode'), error: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) window.location.reload();
      else failed();
    }
  }
  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setNotice({ text: t('hub.settings.copied') });
    } catch {
      setNotice({ text: t('hub.settings.copyFailed'), error: true });
    }
  }
  async function rotate() {
    const result = await change((csrf) => hub.rotateCode(classId, csrf));
    setAsking(false);
    if (!('ok' in result)) return failed();
    setCode(result.ok.class_code);
    setNotice({ text: t('hub.settings.newCodeDone') });
    retry();
  }
  async function set(body: { active?: boolean; auto_approve_results?: boolean }) {
    const result = await change((csrf) => hub.saveSettings(classId, body, csrf));
    if ('ok' in result) {
      setNotice({ text: t('hub.settings.saved') });
      retry();
    } else failed();
  }

  return (
    <>
      <Head classId={classId} page="settings" />
      {notice ? <Notice text={notice.text} error={notice.error} /> : null}
      {state.status !== 'ok' ? (
        <Status state={state} retry={retry} />
      ) : (
        <>
          <section className="card section" aria-labelledby="code-title">
            <h2 id="code-title" className="h2">
              {t('hub.settings.codeTitle')}
            </h2>
            <p className="muted">{t('hub.settings.codeHelp')}</p>
            {code ? (
              <code className="password" aria-label={code.split('').join(' ')}>
                {code}
              </code>
            ) : null}
            <p>
              {state.data.code_live ? (
                t('school.codeUntil', { date: day(state.data.code_expires_at) })
              ) : (
                <span className="chip warn">{t(state.data.active ? 'school.codeExpired' : 'hub.settings.inactive')}</span>
              )}
            </p>
            {asking ? <Confirm text={t('school.confirmNewCode', { name: state.data.name })} onYes={rotate} onNo={() => setAsking(false)} /> : null}
              <div className="actions">
                {code ? (
                  <button type="button" className="btn primary" onClick={() => void copy()}>
                    {t('hub.settings.copy')}
                  </button>
                ) : (
                  <button type="button" className="btn primary" onClick={() => void show()}>
                    {t('hub.settings.show')}
                  </button>
                )}
                <button type="button" className="btn secondary" onClick={() => setAsking(true)}>
                  {t('school.newCode')}
                </button>
              </div>
          </section>
          <section className="card section form" aria-labelledby="switch-title">
            <h2 id="switch-title" className="h2">
              {t('hub.settings.switches')}
            </h2>
            <label className="check">
              <input type="checkbox" checked={state.data.active} onChange={(e) => void set({ active: e.target.checked })} />
              {t('hub.settings.active')}
            </label>
            <label className="check">
              <input type="checkbox" checked={state.data.auto_approve_results} onChange={(e) => void set({ auto_approve_results: e.target.checked })} aria-describedby="auto-help" />
              {t('hub.settings.auto')}
            </label>
            <p id="auto-help" className="muted small">
              {t('hub.settings.autoHelp')}
            </p>
          </section>
          <p className="muted">
            {t('dash.students', { n: state.data.enrolled })} · {t('hub.settings.teachers', { names: state.data.teachers.join(', ') || '—' })}
          </p>
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------------------ D-02 additions: my name, my class
export function MyClassTools({ onCreated }: { onCreated: () => void }) {
  const { t } = useI18n();
  const [options, retry] = useLoad(hub.options, 'options');
  if (options.status !== 'ok') return null;
  return <MyClassForms options={options.data} onCreated={onCreated} onSaved={retry} />;
}

function MyClassForms({ options, onCreated, onSaved }: { options: HubOptions; onCreated: () => void; onSaved: () => void }) {
  const { t } = useI18n();
  const change = useChange();
  const saved = options.display_name ?? '';
  const [name, setName] = useState<string | null>(null); // null: not being changed
  const [grade, setGrade] = useState('9');
  const [section, setSection] = useState('');
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [shown, setShown] = useState(saved);
  const box = useRef<HTMLInputElement>(null);
  const editing = name !== null;
  useEffect(() => {
    if (editing) box.current?.focus();
  }, [editing]);

  async function saveName(e: FormEvent) {
    e.preventDefault();
    const result = await change((csrf) => hub.saveMe((name ?? '').trim() || null, csrf));
    setNotice('ok' in result ? { text: t('hub.mine.nameSaved') } : { text: t('hub.mine.nameError'), error: true });
    if ('ok' in result) {
      setShown((name ?? '').trim());
      setName(null);
      onSaved();
    }
  }
  async function create(e: FormEvent) {
    e.preventDefault();
    if (!/^[A-Za-z0-9]{1,8}$/.test(section.trim())) return setNotice({ text: t('school.add.sectionError'), error: true });
    const result = await change((csrf) => hub.createClass(Number(grade), section.trim(), csrf));
    if ('ok' in result) {
      onCreated();
      window.location.hash = routeHash({ page: 'settings', id: result.ok.class_id });
    } else setNotice({ text: t(result.error === 'class_exists' ? 'school.add.exists' : 'dash.error'), error: true });
  }
  return (
    <section className="section" aria-label={t('hub.mine.label')}>
      {notice ? <Notice text={notice.text} error={notice.error} /> : null}
      {options.can_create_class ? (
        <form className="form form-row card section" onSubmit={create} noValidate aria-labelledby="own-class">
          <h2 id="own-class" className="h3 full">
            {t('school.add.title')}
          </h2>
          <div>
            <label htmlFor="own-grade">{t('school.add.grade')}</label>
            <select id="own-grade" value={grade} onChange={(e) => setGrade(e.target.value)}>
              {[8, 9, 10, 11, 12].map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="own-section">{t('school.add.section')}</label>
            <input id="own-section" maxLength={8} value={section} onChange={(e) => setSection(e.target.value)} />
          </div>
          <button className="btn primary" type="submit">
            {t('school.add.submit')}
          </button>
        </form>
      ) : null}
      <form className="form form-row card section" onSubmit={saveName} noValidate>
        <div>
          <label htmlFor="my-name">{t('hub.mine.name')}</label>
          <input
            ref={box}
            id="my-name"
            autoComplete="name"
            maxLength={60}
            disabled={!editing}
            value={name ?? shown}
            onChange={(e) => setName(e.target.value)}
            aria-describedby="my-name-help"
          />
        </div>
        {/* Different keys: pressing Edit must not turn that same button into Save under the pointer. */}
        {editing ? (
          <button key="save" className="btn primary" type="submit">
            {t('hub.mine.save')}
          </button>
        ) : (
          <button
            key="edit"
            className="btn secondary"
            type="button"
            onClick={() => {
              setNotice(null);
              setName(shown);
            }}
          >
            {t('hub.mine.edit')}
          </button>
        )}
        {editing ? (
          <button className="btn secondary" type="button" onClick={() => setName(null)}>
            {t('hub.mine.cancel')}
          </button>
        ) : null}
        <p id="my-name-help" className="muted small full">
          {t('hub.mine.nameHelp')}
        </p>
      </form>
    </section>
  );
}
