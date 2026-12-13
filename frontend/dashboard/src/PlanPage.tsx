// D-13 School plan (FR-107): for a school admin, their school's licence: pilot or institution, seats used of
// seats (a seat is used only by a student with family OK), the end date and days left, and what happens when it
// ends. Read only: plans are added by the Rahyaab team (admin command); no payment data is shown or kept.

import { planView, school } from './api';
import { useI18n } from './i18n';
import { Status, useLoad } from './load';

export function PlanPage() {
  const { t } = useI18n();
  const [plan, retry] = useLoad(school.plan, 'school-plan');
  return (
    <>
      <header className="head">
        <h1 className="h1">{t('plan.title')}</h1>
      </header>
      {plan.status !== 'ok' ? <Status state={plan} retry={retry} adminOnly /> : <PlanBody view={planView(plan.data)} />}
      <p className="muted">{t('plan.seatRule')}</p>
      <p className="muted">{t('plan.renew')}</p>
    </>
  );
}

function PlanBody({ view }: { view: ReturnType<typeof planView> }) {
  const { t } = useI18n();
  if (view.state === 'none') {
    return (
      <div role="alert" className="card notice">
        <p>{t('plan.none')}</p>
      </div>
    );
  }
  const { seats } = view;
  return (
    <>
      {view.state === 'ended' ? (
        <div role="alert" className="card notice">
          <p>{t('plan.ended', { date: view.endsOn })}</p>
        </div>
      ) : view.soon ? (
        <div role="status" className="card notice">
          <p>{t('plan.soon')}</p>
        </div>
      ) : null}
      <section className="stats" aria-label={t('plan.title')}>
        <div className="card">
          <span className="muted">{t('plan.kindLabel')}</span>
          <span className="stat">{t(`plan.kind.${view.kind}`)}</span>
        </div>
        <div className="card">
          <span className="muted">{t('plan.seatsLabel')}</span>
          {seats.total === null ? (
            <span>{t('plan.noLimit', { used: seats.used })}</span>
          ) : (
            <>
              <span className="stat">{t('plan.seats', { used: seats.used, total: seats.total })}</span>
              <progress className="meter" max={seats.total} value={Math.min(seats.used, seats.total)} aria-label={t('plan.seatsLabel')}>
                {seats.percent}%
              </progress>
            </>
          )}
        </div>
        <div className="card">
          <span className="muted">{t('plan.endsLabel')}</span>
          <span className="stat">{view.endsOn}</span>
          {view.state === 'active' ? <span>{t('plan.daysLeft', { n: view.daysLeft })}</span> : null}
        </div>
      </section>
      {seats.full ? (
        <div role="status" className="card notice">
          <p>{t('plan.full')}</p>
        </div>
      ) : null}
    </>
  );
}
