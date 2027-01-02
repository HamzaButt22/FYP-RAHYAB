// D-14 Courses for your students (FR-115): a school admin adds courses the school can give its own students
// (its own clubs, a partner's course, a platform it pays for). Students see them under "From your school" on
// their path pages, never mixed into the ranking. Needs an active plan to add or change; removing only hides a
// course (students who saved it keep it). The server checks every field again (routers/school_courses.py).

import { useState, type FormEvent } from 'react';

import { by_class } from '../../../design/game/frameworks/streams.json';
import { groups, topics } from '../../../design/game/frameworks/concepts.json';
import { courseProblems, school, type SchoolClass, type SchoolCourse, type SchoolCourseIn } from './api';
import { useI18n } from './i18n';
import { Status, useLoad } from './load';
import { Confirm } from './Scene';
import { ClassChecks, useChange } from './SchoolPage';

const LEVELS = Object.entries(by_class as Record<string, { paths: { id: string; name: string }[] }>);
const PATH_NAMES = Object.fromEntries(LEVELS.flatMap(([, level]) => level.paths.map((p) => [p.id, p.name])));
const EMPTY: SchoolCourseIn = {
  title: '', provider: '', summary: '', url: '', mode: 'online', cost: 'free', paths: [], min_class: null, class_ids: null, topics: [],
};

export function SchoolCoursesPage() {
  const { t } = useI18n();
  const [courses, retryCourses] = useLoad(school.courses, 'school-courses');
  const [classes, retryClasses] = useLoad(school.classes, 'school-classes');
  const [plan, retryPlan] = useLoad(school.plan, 'school-plan');
  const [editing, setEditing] = useState<SchoolCourse | 'new' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const retry = () => {
    retryCourses();
    retryClasses();
    retryPlan();
  };
  const notReady = [courses, classes, plan].find((l) => l.status !== 'ok');
  return (
    <>
      <header className="head">
        <h1 className="h1">{t('schoolCourses.title')}</h1>
      </header>
      <p className="muted">{t('schoolCourses.help')}</p>
      {notReady || courses.status !== 'ok' || classes.status !== 'ok' || plan.status !== 'ok' ? (
        <Status state={notReady ?? courses} retry={retry} adminOnly />
      ) : (
        <>
          {!plan.data.active ? (
            <div role="alert" className="card notice">
              <p>{t('schoolCourses.inactive')}</p>
            </div>
          ) : null}
          {message ? (
            <p role="status" className="card notice">
              {message}
            </p>
          ) : null}
          <CourseTable
            courses={courses.data}
            classes={classes.data}
            canChange={plan.data.active}
            onEdit={(c) => setEditing(c)}
            onRemoved={(title) => {
              setMessage(t('schoolCourses.removed', { title }));
              retryCourses();
            }}
          />
          {editing ? (
            <CourseForm
              key={editing === 'new' ? 'new' : editing.id}
              course={editing === 'new' ? null : editing}
              classes={classes.data}
              onCancel={() => setEditing(null)}
              onDone={(text) => {
                setEditing(null);
                setMessage(text);
                retryCourses();
              }}
            />
          ) : plan.data.active ? (
            <button type="button" className="btn primary" onClick={() => { setMessage(null); setEditing('new'); }}>
              {t('schoolCourses.add')}
            </button>
          ) : null}
        </>
      )}
    </>
  );
}

function CourseTable({
  courses,
  classes,
  canChange,
  onEdit,
  onRemoved,
}: {
  courses: SchoolCourse[];
  classes: SchoolClass[];
  canChange: boolean;
  onEdit: (c: SchoolCourse) => void;
  onRemoved: (title: string) => void;
}) {
  const { t } = useI18n();
  const change = useChange();
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState<SchoolCourse | null>(null);
  if (courses.length === 0) return <p className="muted">{t('schoolCourses.none')}</p>;
  const classNames = (ids: string[] | null) =>
    ids ? classes.filter((c) => ids.includes(c.id)).map((c) => c.name).join(', ') : t('schoolCourses.allClassesShort');

  async function remove(c: SchoolCourse) {
    const result = await change((csrf) => school.removeCourse(c.id, csrf));
    if ('ok' in result) onRemoved(c.title);
    else setFailed(true);
    setAsking(null);
  }

  return (
    <div className="card table-card">
      {asking ? <Confirm text={t('schoolCourses.removeAsk', { title: asking.title })} onYes={() => remove(asking)} onNo={() => setAsking(null)} /> : null}
      {failed ? <p className="field-error" role="alert">{t('dash.error')}</p> : null}
      <div className="table-scroll">
        <table className="tbl">
          <caption className="sr-only">{t('schoolCourses.title')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('schoolCourses.colCourse')}</th>
              <th scope="col">{t('schoolCourses.colFor')}</th>
              <th scope="col">
                <span className="sr-only">{t('schoolCourses.colActions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {courses.map((c) => (
              <tr key={c.id}>
                <td className="wrap">
                  <b>{c.title}</b> · {c.provider}
                  <br />
                  <span className="muted small">
                    {t(`schoolCourses.mode.${c.mode}`)} · {t(`schoolCourses.cost.${c.cost}`)}
                  </span>
                </td>
                <td className="wrap">
                  {c.paths.map((p) => PATH_NAMES[p] ?? p).join(', ')}
                  <br />
                  <span className="muted small">{classNames(c.class_ids)}</span>
                </td>
                <td>
                  {canChange ? (
                    <button type="button" className="btn secondary" aria-label={t('schoolCourses.editLabel', { title: c.title })} onClick={() => onEdit(c)}>
                      {t('schoolCourses.editShort')}
                    </button>
                  ) : null}{' '}
                  <button type="button" className="btn secondary" aria-label={t('schoolCourses.removeLabel', { title: c.title })} onClick={() => setAsking(c)}>
                    {t('schoolCourses.remove')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CourseForm({
  course,
  classes,
  onCancel,
  onDone,
}: {
  course: SchoolCourse | null;
  classes: SchoolClass[];
  onCancel: () => void;
  onDone: (message: string) => void;
}) {
  const { t } = useI18n();
  const change = useChange();
  const [form, setForm] = useState<SchoolCourseIn>(() => {
    if (!course) return EMPTY;
    const { title, provider, summary, url, mode, cost, paths, min_class, class_ids, topics } = course;
    return { title, provider, summary, url: url ?? '', mode, cost, paths, min_class, class_ids, topics };
  });
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<SchoolCourseIn>) => setForm((f) => ({ ...f, ...patch }));
  const toggle = (list: string[], id: string, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id));
  const fieldError = (field: string) =>
    problems[field] ? (
      <p id={`sc-${field}-error`} className="field-error" role="alert">
        {t(`schoolCourses.err.${problems[field]}`)}
      </p>
    ) : null;
  const invalid = (field: string) =>
    problems[field] ? { 'aria-invalid': true as const, 'aria-describedby': `sc-${field}-error` } : {};

  async function save(e: FormEvent) {
    e.preventDefault();
    const found = courseProblems(form);
    setProblems(found);
    setError(null);
    if (Object.keys(found).length) return setError(t('schoolCourses.fixFields'));
    const body = { ...form, url: form.url?.trim() ? form.url.trim() : null };
    setBusy(true);
    const result = await change((csrf) => (course ? school.editCourse(course.id, body, csrf) : school.addCourse(body, csrf)));
    setBusy(false);
    if ('ok' in result) return onDone(t(course ? 'schoolCourses.saved' : 'schoolCourses.added', { title: result.ok.title }));
    if (result.error === 'licence_inactive') setError(t('schoolCourses.inactive'));
    else if (result.fields?.school_courses === 'too_many') setError(t('schoolCourses.tooMany'));
    else if (result.error === 'validation_error') {
      setProblems(result.fields ?? {});
      setError(t('schoolCourses.fixFields'));
    }
    else setError(t('dash.error'));
  }

  const title = course ? t('schoolCourses.edit', { title: course.title }) : t('schoolCourses.add');
  return (
    <section className="card section" aria-labelledby="sc-form-title">
      <h2 id="sc-form-title" className="h2">
        {title}
      </h2>
      <p className="muted small">{t('schoolCourses.responsible')}</p>
      <form className="form" onSubmit={save} noValidate>
        <label htmlFor="sc-title">{t('schoolCourses.f.title')}</label>
        <input id="sc-title" maxLength={80} value={form.title} onChange={(e) => set({ title: e.target.value })} {...invalid('title')} />
        {fieldError('title')}
        <label htmlFor="sc-provider">{t('schoolCourses.f.provider')}</label>
        <input id="sc-provider" maxLength={80} value={form.provider} onChange={(e) => set({ provider: e.target.value })} {...invalid('provider')} />
        {fieldError('provider')}
        <label htmlFor="sc-summary">{t('schoolCourses.f.summary')}</label>
        <textarea id="sc-summary" maxLength={200} rows={3} value={form.summary} onChange={(e) => set({ summary: e.target.value })} {...invalid('summary')} />
        {fieldError('summary')}
        <label htmlFor="sc-url">{t('schoolCourses.f.url')}</label>
        <input id="sc-url" type="url" inputMode="url" maxLength={300} aria-describedby="sc-url-help" value={form.url ?? ''} onChange={(e) => set({ url: e.target.value })} {...invalid('url')} />
        <p id="sc-url-help" className="muted small">
          {t('schoolCourses.f.urlHelp')}
        </p>
        {fieldError('url')}
        <label htmlFor="sc-mode">{t('schoolCourses.f.mode')}</label>
        <select id="sc-mode" value={form.mode} onChange={(e) => set({ mode: e.target.value as SchoolCourseIn['mode'] })}>
          {(['online', 'physical', 'both'] as const).map((m) => (
            <option key={m} value={m}>
              {t(`schoolCourses.mode.${m}`)}
            </option>
          ))}
        </select>
        <label htmlFor="sc-cost">{t('schoolCourses.f.cost')}</label>
        <select id="sc-cost" value={form.cost} onChange={(e) => set({ cost: e.target.value as SchoolCourseIn['cost'] })}>
          {(['free', 'school_paid', 'paid'] as const).map((c) => (
            <option key={c} value={c}>
              {t(`schoolCourses.cost.${c}`)}
            </option>
          ))}
        </select>
        <label htmlFor="sc-min">{t('schoolCourses.f.minClass')}</label>
        <select id="sc-min" value={form.min_class ?? ''} onChange={(e) => set({ min_class: e.target.value ? Number(e.target.value) : null })}>
          <option value="">{t('schoolCourses.f.anyClass')}</option>
          {[8, 9, 10, 11, 12].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>

        <fieldset className="checks" {...invalid('paths')}>
          <legend>{t('schoolCourses.f.paths')}</legend>
          {LEVELS.map(([level, { paths }]) => (
            <div key={level}>
              <p className="muted small">{level}</p>
              {paths.map((p) => (
                <label key={p.id} className="check">
                  <input type="checkbox" checked={form.paths.includes(p.id)} onChange={(e) => set({ paths: toggle(form.paths, p.id, e.target.checked) })} />
                  {p.name}
                </label>
              ))}
            </div>
          ))}
        </fieldset>
        {fieldError('paths')}

        <fieldset className="checks">
          <legend>{t('schoolCourses.f.classes')}</legend>
          <label className="check">
            <input type="radio" name="sc-who" checked={form.class_ids === null} onChange={() => set({ class_ids: null })} />
            {t('schoolCourses.f.allClasses')}
          </label>
          <label className="check">
            <input type="radio" name="sc-who" checked={form.class_ids !== null} onChange={() => set({ class_ids: [] })} />
            {t('schoolCourses.f.chosenClasses')}
          </label>
        </fieldset>
        {form.class_ids !== null ? (
          <ClassChecks classes={classes} chosen={form.class_ids} onChange={(ids) => set({ class_ids: ids })} legend={t('schoolCourses.f.chosenClasses')} />
        ) : null}

        <fieldset className="checks" aria-describedby="sc-topics-help">
          <legend>{t('schoolCourses.f.topics')}</legend>
          <p id="sc-topics-help" className="muted small">
            {t('schoolCourses.f.topicsHelp')}
          </p>
          {groups.map((g) => (
            <div key={g.id}>
              <p className="muted small">{g.title}</p>
              {topics
                .filter((tp) => tp.paths.some((p) => g.paths.includes(p)))
                .map((tp) => (
                  <label key={`${g.id}:${tp.id}`} className="check">
                    <input type="checkbox" checked={form.topics.includes(tp.id)} onChange={(e) => set({ topics: toggle(form.topics, tp.id, e.target.checked) })} />
                    {tp.title}
                  </label>
                ))}
            </div>
          ))}
        </fieldset>
        {fieldError('topics')}

        {error ? (
          <p className="field-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="actions">
          <button className="btn primary" type="submit" disabled={busy} aria-busy={busy}>
            {t('schoolCourses.save')}
          </button>{' '}
          <button className="btn secondary" type="button" onClick={onCancel}>
            {t('schoolCourses.cancel')}
          </button>
        </div>
      </form>
    </section>
  );
}
