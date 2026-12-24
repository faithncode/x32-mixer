const test = require('node:test');
const assert = require('node:assert');
const L = require('../src/shared/levelmath');
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);

test('compressor curve', () => {
  const o = { thr: -20, ratio: 4 };
  near(L.compOut(-30, o), -30);
  near(L.compOut(0, o), -15);
  near(L.compOut(0, { ...o, mgain: 6 }), -9);
  near(L.compOut(0, { ...o, mix: 0 }), 0);
  near(L.compOut(-30, { ...o, ratio: 2, expand: true }), -40);
  // the soft knee joins the straight parts without a step
  near(L.compOut(-25.001, { ...o, knee: 5 }), L.compOut(-24.999, { ...o, knee: 5 }));
  near(L.compOut(-15.001, { ...o, knee: 5 }), L.compOut(-14.999, { ...o, knee: 5 }));
});

test('gate curve', () => {
  near(L.gateOut(-30, { thr: -40, range: 20, mode: 'GATE' }), -30);
  near(L.gateOut(-50, { thr: -40, range: 20, mode: 'GATE' }), -70);
  near(L.gateOut(-45, { thr: -40, range: 20, mode: 'EXP2' }), -50);
  near(L.gateOut(-79, { thr: -40, range: 20, mode: 'EXP4' }), -99);
  near(L.gateOut(-30, { thr: -40, range: 20, mode: 'DUCK' }), -50);
});

test('stream boost: fader first, then sends, never past +10', () => {
  const base = { loud: -24, peak: -20, goal: -12, sends: [{ id: 'a', db: 0 }, { id: 'b', db: 8 }] };
  let p = L.boostPlan({ ...base, fader: -5 });
  near(p.faderAdd, 12);
  assert.deepStrictEqual(p.sendAdds, {});
  p = L.boostPlan({ ...base, fader: 5 });
  near(p.faderAdd, 5);
  near(p.sendAdds.a, 7);
  near(p.sendAdds.b, 2);
  assert.strictEqual(p.limit, 'top');
  p = L.boostPlan({ ...base, fader: 10, sends: [{ id: 'a', db: 10 }] });
  near(p.faderAdd, 0);
  near(p.sendAdds.a, 0);
  assert.strictEqual(p.limit, 'top');
});

test('stream boost stops under clipping and never turns down', () => {
  const p = L.boostPlan({ loud: -24, peak: -8, goal: -12, fader: 0, sends: [] });
  near(p.faderAdd, 5);
  assert.strictEqual(p.limit, 'peak');
  assert.strictEqual(L.boostPlan({ loud: -8, peak: -5, goal: -12, fader: 0, sends: [] }).need, 0);
  assert.strictEqual(L.boostPlan({ loud: -20, peak: -2, goal: -12, fader: 0, sends: [] }).limit, 'peak');
});
