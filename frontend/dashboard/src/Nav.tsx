// The side menu (D-02): the main buttons, and under the open one its own pages. Under "Classes" are the pages of
// one class (the class you are on, else the last one you opened), so the middle of the screen holds only the work.

import { useState } from 'react';

import logo from '../../../design/brand/logo/svg/branch-light.svg';
import { CLASS_PAGES, dash, PANEL_ROLES, routeHash, type ClassRoute, type Route } from './api';
import { useI18n } from './i18n';
import { useLoad } from './load';
import { useSession } from './session';

const SCHOOL_PAGES = [undefined, 'invite', 'classes'] as const;

function classOf(route: Route): string | null {
  if (route.page === 'student') return route.classId;
  return 'id' in route ? route.id : null;
}

function Main({ route, on, label }: { route: Route; on: boolean; label: string }) {
  return (
    <a className={on ? 'nav on' : 'nav'} href={routeHash(route)} aria-current={on ? 'page' : undefined}>
      {label}
    </a>
  );
}

function Sub({ route, on, label }: { route: Route; on: boolean; label: string }) {
  return (
    <a className={on ? 'subnav on' : 'subnav'} href={routeHash(route)} aria-current={on ? 'page' : undefined}>
      {label}
    </a>
  );
}

function ClassPages({ route }: { route: Route }) {
  const { t } = useI18n();
  const open = classOf(route);
  const [last, setLast] = useState(open);
  if (open && open !== last) setLast(open);
  const [classes] = useLoad(dash.classes, `nav:${open ?? ''}`);
  if (classes.status !== 'ok' || classes.data.length === 0) return null;
  const chosen = classes.data.find((c) => c.id === (open ?? last)) ?? classes.data[0];
  const page: ClassRoute['page'] | null = route.page === 'student' ? 'class' : 'id' in route ? route.page : null;
  return (
    <div className="sub" role="group" aria-label={t('hub.nav.label')}>
      {classes.data.length > 1 ? (
        <select
          className="sub-pick"
          aria-label={t('nav.pickClass')}
          value={chosen.id}
          onChange={(e) => {
            window.location.hash = routeHash({ page: page ?? 'class', id: e.target.value });
          }}
        >
          {classes.data.map((c) => (
            <option key={c.id} value={c.id}>
              {t('roster.title', { name: c.name })}
            </option>
          ))}
        </select>
      ) : (
        <span className="sub-title">{t('roster.title', { name: chosen.name })}</span>
      )}
      {CLASS_PAGES.map((p) => (
        <Sub key={p} route={{ page: p, id: chosen.id }} on={p === page && chosen.id === open} label={t(`hub.nav.${p}`)} />
      ))}
    </div>
  );
}

export function Nav({ route }: { route: Route }) {
  const { t } = useI18n();
  const { me, signOut } = useSession();
  const inClasses = route.page === 'classes' || 'id' in route;
  return (
    <nav className="side" aria-label={t('nav.label')}>
      <div className="brand">
        <img src={logo} alt="" aria-hidden="true" width={26} height={26} />
        <span className="brand-word">rahyaab</span>
      </div>
      {me.role === 'researcher' ? (
        <Main route={{ page: 'research' }} on label={t('nav.research')} />
      ) : (
        <>
          <Main route={{ page: 'classes' }} on={inClasses} label={t('nav.classes')} />
          {inClasses ? <ClassPages route={route} /> : null}
          {PANEL_ROLES.includes(me.role) ? <Main route={{ page: 'panel' }} on={route.page === 'panel'} label={t('nav.panel')} /> : null}
        </>
      )}
      {me.role === 'school_admin' ? (
        <>
          <Main route={{ page: 'school' }} on={route.page === 'school'} label={t('nav.school')} />
          {route.page === 'school' ? (
            <div className="sub" role="group" aria-label={t('nav.schoolPages')}>
              {SCHOOL_PAGES.map((part) => (
                <Sub key={part ?? 'staff'} route={{ page: 'school', part }} on={route.part === part} label={t(`school.nav.${part ?? 'staff'}`)} />
              ))}
            </div>
          ) : null}
          <Main route={{ page: 'plan' }} on={route.page === 'plan'} label={t('nav.plan')} />
          <Main route={{ page: 'courses' }} on={route.page === 'courses'} label={t('nav.courses')} />
        </>
      ) : null}
      <div className="side-foot">
        <p className="muted small">{t('auth.signedInAs', { email: me.email })}</p>
        <button type="button" className="btn secondary small-btn" onClick={signOut}>
          {t('auth.signOut')}
        </button>
      </div>
    </nav>
  );
}
