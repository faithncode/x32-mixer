/* global X32, LevelMath, state, el, onFrame, prepCanvas, meterValues, known, setParam, beginDrag, connState */
'use strict';
// ---------------------------------------------------------------------------
// Compressor and gate pictures: the curve with a live dot, and the last seconds
// of sound with how far it is being turned down. Drag either to set the threshold.
// ---------------------------------------------------------------------------
const DYN_FLOOR = { dyn: -60, gate: -80 };
const DYN_HISTORY = 200; // samples of 40 ms = 8 s

// Where the console reports how far this strip is turned down (a gain, 1 = not at all).
function dynReductionSlot(s, kind) {
  if (s.kind === 'ch') return [1, (kind === 'gate' ? 32 : 64) + s.n - 1];
  if (kind === 'gate') return null;
  return { bus: [2, 24 + s.n], mtx: [2, 40 + s.n], main: [2, 47], mono: [2, 48] }[s.kind] || null;
}

function DynGraph(scope, s, kind) {
  const p = `${s.prefix}/${kind}`;
  const floor = DYN_FLOOR[kind];
  const role = kind === 'gate' ? 'gateThr' : 'dynThr';
  const curve = el('canvas', { class: 'dyn-curve', title: 'Drag left or right to set the threshold' });
  const roll = el('canvas', { class: 'dyn-roll', title: 'Drag up or down to set the threshold' });
  const say = el('div', { class: 'dyn-say' });
  const slot = dynReductionSlot(s, kind);
  const hist = [];
  const val = (k, map) => {
    const v = state.get(`${p}/${k}`);
    return typeof v === 'number' ? (map ? X32.PARAMS[map].map.toUnit(v) : v) : undefined;
  };
  const settings = () =>
    kind === 'gate'
      ? { thr: val('thr', 'gateThr') ?? -80, range: val('range', 'gateRange') ?? 3, mode: X32.ENUMS.gateMode[val('mode') ?? 3] }
      : { thr: val('thr', 'dynThr') ?? 0, ratio: X32.RATIO_VALUES[val('ratio') ?? 0], knee: val('knee', 'knee') ?? 0, mgain: val('mgain', 'mgain') ?? 0, mix: (val('mix', 'mix') ?? 100) / 100, expand: val('mode') === 1 };
  const out = (x, o) => (kind === 'gate' ? LevelMath.gateOut(x, o) : LevelMath.compOut(x, o));
  const toDb = (lin) => (lin > 0 ? Math.max(-90, 20 * Math.log10(lin)) : -90);
  const input = () => {
    if (s.kind === 'main') return toDb(Math.max(meterValues[2][22] || 0, meterValues[2][23] || 0));
    return toDb((s.kind === 'ch' ? meterValues[1][s.n - 1] : meterValues[s.meter[0]][s.meter[1]]) || 0);
  };
  const reduction = () => {
    const g = slot ? meterValues[slot[0]][slot[1]] : 1;
    return g > 0 && g < 1 ? -20 * Math.log10(g) : 0;
  };

  for (const [canvas, horizontal] of [[curve, true], [roll, false]]) {
    canvas.addEventListener('pointerdown', (e) => {
      const path = `${p}/thr`;
      if (!known(path)) return;
      const map = X32.PARAMS[role].map;
      const start = map.toUnit(state.get(path));
      beginDrag(e, canvas, [path], (ev) => {
        const r = canvas.getBoundingClientRect();
        const moved = horizontal ? (ev.clientX - e.clientX) / r.width : (e.clientY - ev.clientY) / r.height;
        setParam(path, map.fromUnit(Math.max(floor, Math.min(0, start + moved * -floor))));
      });
    });
  }

  let last = 0;
  onFrame(scope, () => {
    const now = performance.now();
    if (now - last < 40) return;
    last = now;
    const on = state.get(`${p}/on`) === 1;
    const o = settings();
    const live = connState === 'connected';
    const x = live ? input() : -90;
    const gr = live && on ? reduction() : 0;
    hist.push([x, gr]);
    if (hist.length > DYN_HISTORY) hist.shift();
    say.textContent = !on ? `Off. The sound passes unchanged.` : x < -70 ? 'No sound right now.' : gr >= 0.5 ? `Turning down ${gr.toFixed(1)} dB right now.` : 'Not turning anything down right now.';
    say.classList.toggle('busy', gr >= 0.5);
    drawCurveBox(on, o, x, gr);
    drawRoll(on, o);
  });

  function drawCurveBox(on, o, x, gr) {
    const g = prepCanvas(curve);
    if (!g) return;
    const { ctx, w, h } = g;
    const X = (db) => ((db - floor) / -floor) * w;
    const Y = (db) => h - ((db - floor) / -floor) * h;
    ctx.font = '10px system-ui';
    for (let db = floor + 20; db < 0; db += 20) {
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fillRect(X(db), 0, 1, h);
      ctx.fillRect(0, Y(db), w, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillText(String(db), X(db) + 3, h - 4);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; // unchanged sound
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(w, 0);
    ctx.stroke();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = '#f5a524';
    ctx.beginPath();
    ctx.moveTo(X(o.thr), 0);
    ctx.lineTo(X(o.thr), h);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = on ? '#4fd1c5' : '#6b717c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= w; i += 2) {
      const y = Y(Math.max(floor - 20, out(floor + (i / w) * -floor, o)));
      if (i) ctx.lineTo(i, y);
      else ctx.moveTo(i, y);
    }
    ctx.stroke();
    if (x > floor) {
      ctx.fillStyle = gr >= 0.5 ? '#ff7a45' : '#fff';
      ctx.beginPath();
      ctx.arc(Math.min(w - 5, X(x)), Math.max(5, Math.min(h - 5, Y(x - gr + (on && o.mgain ? o.mgain : 0)))), 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawRoll(on, o) {
    const g = prepCanvas(roll);
    if (!g) return;
    const { ctx, w, h } = g;
    const Y = (db) => h - ((Math.max(floor, db) - floor) / -floor) * h;
    const dx = w / DYN_HISTORY;
    hist.forEach(([x, gr], i) => {
      const at = w - (hist.length - i) * dx;
      ctx.fillStyle = x >= o.thr ? 'rgba(79,209,197,0.6)' : 'rgba(79,209,197,0.28)';
      ctx.fillRect(at, Y(x), dx + 0.5, h - Y(x));
      if (gr > 0.1) {
        ctx.fillStyle = 'rgba(255,122,69,0.85)'; // turned down, hanging from the top
        ctx.fillRect(at, 0, dx + 0.5, Math.min(h, (gr / -floor) * h));
      }
    });
    ctx.fillStyle = '#f5a524';
    for (let i = 0; i < w; i += 8) ctx.fillRect(i, Y(o.thr), 4, 1);
    ctx.font = '10px system-ui';
    ctx.fillText(`Threshold ${o.thr.toFixed(0)} dB`, 6, Y(o.thr) < 16 ? Y(o.thr) + 12 : Y(o.thr) - 4);
  }

  return el('div', { class: 'dyn-view' }, [
    curve,
    el('div', { class: 'dyn-side' }, [
      roll,
      el('div', { class: 'dyn-foot' }, [say, el('span', { class: 'key', style: '--k:#4fd1c5', text: 'Sound' }), slot ? el('span', { class: 'key', style: '--k:#ff7a45', text: 'Turned down' }) : null, el('span', { class: 'key', style: '--k:#f5a524', text: 'Threshold (drag it)' })]),
    ]),
  ]);
}
