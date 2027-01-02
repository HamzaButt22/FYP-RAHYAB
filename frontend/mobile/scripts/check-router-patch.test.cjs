// patches/expo-router@58.0.30.patch: Android can start a new copy of the app screen before the old one has closed.
// Unpatched, the old copy switched off `router` for both, and every button that navigates failed with "The
// imperative router is unavailable before the first render has finished". This runs the library's own bridge code in
// that order. If an update of expo-router makes this pass without the patch, remove the patch.
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const test = require('node:test');

test('router keeps working for the screen that is still open', () => {
  globalThis.__DEV__ = false;
  const file = path.join(__dirname, '../node_modules/expo-router/build/global-state/routingQueueContext.js');
  const router = {};
  const off = () => {
    throw new Error('router is off');
  };
  let effect;
  const load = Module._load;
  Module._load = function (request, parent, ...rest) {
    if (parent?.filename === file) {
      if (request === './router')
        return { router, unboundRouter: { push: off }, createImperativeRouter: (enqueue) => ({ push: (to) => enqueue(to) }) };
      if (request.endsWith('useClientLayoutEffect')) return { useClientLayoutEffect: (run) => (effect = run) };
      if (request === 'react') return { createContext: () => ({}) };
      return {};
    }
    return load.call(this, request, parent, ...rest);
  };
  let bridge;
  try {
    bridge = require(file).ImperativeRoutingQueueBridge;
  } finally {
    Module._load = load;
  }
  const open = (name) => {
    bridge({ enqueue: (to) => `${name}:${to}`, setTransitionMode() {} });
    return effect();
  };

  const closeOld = open('old');
  const closeNew = open('new');
  closeOld();
  assert.equal(router.push('/join'), 'new:/join'); // the error on the Welcome screen
  const closeThird = open('third');
  closeThird();
  assert.equal(router.push('/join'), 'new:/join'); // and the other way round
  closeNew();
  assert.throws(() => router.push('/join'), /router is off/);
});
