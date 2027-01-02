// Nobody is made to try jobs they do not like: one kind of job is enough to finish every interest stop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { valleyToGameEvents, typeOfTask } from '../../valleyBridge.ts';
import { CARAVAN_STOPS } from './caravan.ts';
import { canCloseDay, canPick, caravan, careerWorkshop, WORKSHOP_MIN_ROUNDS } from './levels/interestLevels.ts';
import { ALL_TASKS } from './tasks.ts';

const ctx = { seed: 7, t: 1000 };

test('the caravan can be finished with the same kind of job at every stop', () => {
  let s = caravan.init(ctx as never).state;
  let sent = 0;
  for (let i = 0; i < CARAVAN_STOPS; i++) {
    const r = caravan.reduce(s, { type: 'CHOOSE_ANY', taskId: 'wheel_workshop' }, ctx as never);
    const route = r.events.find((e) => e.type === 'ROUTE_CHOICE')!;
    const out = valleyToGameEvents({ event_type: 'ROUTE_CHOICE', level_id: 'crossroads_caravan', event_data: route.data as Record<string, unknown> });
    assert.equal(out.length, 5, 'chosen over the five others that were on the screen');
    assert.ok(out.every((e) => e.data?.picked === typeOfTask('wheel_workshop')));
    sent += out.length;
    s = r.state;
    for (const step of ALL_TASKS.wheel_workshop.steps.filter((x) => !x.optional)) s = caravan.reduce(s, { type: 'STEP', stepId: step.id }, ctx as never).state;
    const end = caravan.reduce(s, { type: 'FINISH_JOB' }, ctx as never);
    s = end.state;
    assert.equal(!!end.complete, i === CARAVAN_STOPS - 1);
  }
  assert.equal(sent, 50);
});

test('a job that does not exist is ignored', () => {
  const s = caravan.init(ctx as never).state;
  assert.equal(caravan.reduce(s, { type: 'CHOOSE_ANY', taskId: 'nope' }, ctx as never).state, s);
});

test('the workshop can be finished with one kind of job, which never closes while there is time', () => {
  let s = careerWorkshop.init(ctx as never).state;
  for (let i = 0; i < WORKSHOP_MIN_ROUNDS; i++) {
    assert.ok(canPick(s, 'repair_pump'));
    s = careerWorkshop.reduce(s, { type: 'PICK', taskId: 'repair_pump' }, ctx as never).state;
    for (const step of ALL_TASKS.repair_pump.steps.filter((x) => !x.optional)) s = careerWorkshop.reduce(s, { type: 'STEP', stepId: step.id }, ctx as never).state;
    s = careerWorkshop.reduce(s, { type: 'FINISH_JOB' }, ctx as never).state;
    if (s.bonusOffer) s = careerWorkshop.reduce(s, { type: 'BONUS', take: false }, ctx as never).state;
  }
  assert.ok(canCloseDay(s));
  assert.ok(canPick(s, 'repair_pump'));
});

test('every job has a short, plain line that says what the student will do', () => {
  for (const t of Object.values(ALL_TASKS)) assert.ok(t.job.length > 5 && t.job.length <= 36, `${t.id}: ${t.job}`);
});
