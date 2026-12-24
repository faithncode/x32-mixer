/* global X32, X32FX, state, store, el, $, makeScope, load, readConsole, setParam, known, apply, Knob, Toggle, Fader, Slider, nameOf, onFrame, prepCanvas, beginDrag, confirmDialog, toast, showMenu, clamp01, openPresetDialog, dragging */
'use strict';
// ---------------------------------------------------------------------------
// FX rack: the eight slots on the left, the chosen effect as a front panel.
// Each family has its own look; graphic EQs get real faders.
// ---------------------------------------------------------------------------
let fxScope = null; // the slot list
let fxPanelScope = null; // the open panel
let fxSlot = 0;

const FX_CENTERED = (p) => p.min < 0 && p.max > 0;

function fxTypeName(slot) {
  const def = X32FX.defOf(slot, state.get(X32.fxTypePath(slot)));
  return def ? def.name : '…';
}

// Which channels and buses run through this slot as an insert.
function fxInsertedOn(slot) {
  const sides = { L: [], R: [] };
  for (const s of X32.ALL_STRIPS) {
    const p = X32.insertPaths(s);
    if (!p || state.get(p[0]) !== 1) continue;
    const sel = state.get(p[1]) - 1;
    if (sel >= 0 && sel < 16 && sel >> 1 === slot - 1) sides[sel % 2 ? 'R' : 'L'].push(nameOf(s));
  }
  return sides;
}

const fxReturns = (slot) => (slot <= 4 ? [X32.STRIP_BY_ID[`fxrtn${slot * 2 - 1}`], X32.STRIP_BY_ID[`fxrtn${slot * 2}`]] : []);

function fxUseText(slot) {
  if (slot <= 4) {
    const src = state.get(X32.fxSourcePath(slot, 'l'));
    if (src > 0 && src <= 16) return `Fed by ${nameOf(X32.STRIP_BY_ID[`bus${src}`])}`;
    if (src === 17) return 'Fed by Mono';
  }
  const on = fxInsertedOn(slot);
  const names = [...new Set([...on.L, ...on.R])];
  return names.length ? `On ${names.join(', ')}` : 'Not in use';
}

function disposeFx() {
  fxScope?.dispose();
  fxPanelScope?.dispose();
}

function renderFx() {
  disposeFx();
  fxScope = makeScope();
  fxSlot ||= Number(store.getItem('fxSlot')) || 1;
  const slots = Array.from({ length: X32.FX_SLOTS }, (_, i) => i + 1);
  const inserts = X32.ALL_STRIPS.flatMap((s) => X32.insertPaths(s) || []);
  const sources = [1, 2, 3, 4].flatMap((n) => [X32.fxSourcePath(n, 'l'), X32.fxSourcePath(n, 'r')]);
  load([...slots.map(X32.fxTypePath), ...inserts, ...sources]);

  const buttons = slots.map((n) => {
    const name = el('div', { class: 'fx-slot-name' });
    const use = el('div', { class: 'fx-slot-use' });
    const b = el('button', { class: 'fx-slot', 'data-slot': n, onclick: () => openFxSlot(n) }, [el('span', { class: 'fx-slot-num', text: String(n) }), el('span', { class: 'fx-slot-text' }, [name, use])]);
    fxScope.watch(X32.fxTypePath(n), () => {
      const def = X32FX.defOf(n, state.get(X32.fxTypePath(n)));
      name.textContent = fxTypeName(n);
      b.dataset.look = def ? def.look : '';
    });
    fxScope.watchAll([...inserts, ...sources.filter((p) => p.startsWith(`/fx/${n}/`)), ...X32.strips('bus').map((s) => s.name), ...X32.strips('ch').map((s) => s.name)], () => {
      use.textContent = fxUseText(n);
      if (n === fxSlot) refreshFxUse();
    });
    return b;
  });
  $('fxList').replaceChildren(
    el('div', { class: 'fx-list-title', text: 'Reverbs, delays & more' }), ...buttons.slice(0, 4),
    el('div', { class: 'fx-list-title', text: 'Insert effects' }), ...buttons.slice(4),
  );
  openFxSlot(fxSlot);
}

function openFxSlot(n) {
  fxSlot = n;
  store.setItem('fxSlot', String(n));
  for (const b of $('fxList').querySelectorAll('.fx-slot')) b.classList.toggle('active', Number(b.dataset.slot) === n);
  fxPanelScope?.dispose();
  fxPanelScope = makeScope();
  const scope = fxPanelScope;
  let shown;
  scope.watch(X32.fxTypePath(n), (type) => {
    if (type === shown && shown !== undefined) return;
    const changed = shown !== undefined;
    shown = type;
    // A new effect starts with its own settings: ask the console for them.
    setTimeout(() => scope === fxPanelScope && drawFxPanel(n, type), changed ? 250 : 0);
  });
}

let fxPanelInner = null;
let refreshFxUse = () => {};
function drawFxPanel(n, type) {
  fxPanelInner?.dispose();
  const scope = (fxPanelInner = makeScope());
  fxPanelScope.add(() => scope.dispose());
  const def = X32FX.defOf(n, type);
  if (!def) {
    refreshFxUse = () => {};
    return $('fxPanel').replaceChildren(el('div', { class: 'empty-note', text: 'Reading this slot from the console…' }));
  }
  const path = (i) => X32.fxParPath(n, i + 1);
  load(def.params.map((_, i) => path(i)));

  const use = el('span', { class: 'fx-use' });
  refreshFxUse = () => {
    use.textContent = fxUseText(n);
  };
  refreshFxUse();

  const head = el('div', { class: 'fx-panel-head' }, [
    el('span', { class: 'fx-panel-slot', text: `FX ${n}` }),
    el('button', { class: 'fx-change', text: `${def.name} ▾`, title: 'Change the effect in this slot', onclick: () => openFxPicker(n) }),
    use,
    el('div', { class: 'fx-panel-actions' }, [
      el('button', { class: 'ghost', text: 'Presets…', title: 'Save this effect’s settings on this computer, or load saved ones', onclick: () => openFxPresets(n) }),
    ]),
  ]);

  const face = el('div', { class: `fx-face look-${def.look}` });
  const sides = def.half ? def.sides.map((s, k) => ({ title: s, from: k * def.half, to: (k + 1) * def.half })) : [{ title: '', from: 0, to: def.params.length }];
  face.append(el('div', { class: 'fx-plate' }, [el('span', { class: 'fx-plate-name', text: def.name }), el('span', { class: 'fx-plate-code', text: `SLOT ${n}` })]));
  if (def.look === 'geq') for (const s of sides) face.append(GraphicEq(scope, def, path, s));
  else {
    const screen = FxScreen(scope, def, path);
    if (screen) face.append(screen);
    for (const s of sides) face.append(FxControls(scope, def, path, s));
  }
  const foot = n <= 4 ? FxFeed(scope, n) : null;
  $('fxPanel').replaceChildren(...[head, face, foot].filter(Boolean));
}

// One row of a panel: switches and lists first, then the knobs.
function FxControls(scope, def, path, side) {
  const knobs = [];
  const switches = [];
  for (let i = side.from; i < side.to; i++) {
    const p = def.params[i];
    const label = p.label;
    if (p.kind === 'bool') switches.push(Toggle(scope, path(i), label, { cls: `fx-lamp${label === 'Active' ? ' fx-power' : ''}` }));
    else if (p.kind === 'enum' && p.options.length <= 5) switches.push(FxSelector(scope, path(i), p));
    else if (p.kind === 'enum') knobs.push(Knob(scope, path(i), { label, display: (v) => X32FX.display(p, Math.round(v * (p.options.length - 1))) }, { label, size: 52, steps: p.options.length, def: 0 }));
    else knobs.push(Knob(scope, path(i), { label, display: (v) => X32FX.display(p, v) }, { label, size: 52, def: FX_CENTERED(p) ? X32FX.fromUnit(p, 0) : 0.5 }));
  }
  if (def.time !== undefined && side.from === 0) switches.push(TapTempo(path(def.time), def.params[def.time]));
  return el('div', { class: 'fx-side' }, [
    side.title ? el('div', { class: 'fx-side-title', text: side.title }) : null,
    switches.length ? el('div', { class: 'fx-switches' }, switches) : null,
    el('div', { class: 'fx-knobs' }, knobs),
  ]);
}

function FxSelector(scope, path, p) {
  const buttons = p.options.map((o, i) => el('button', { text: o, onclick: () => known(path) && setParam(path, i) }));
  scope.watch(path, (v) => buttons.forEach((b, i) => b.classList.toggle('active', i === v)));
  return el('div', { class: 'fx-selector' }, [el('span', { class: 'fx-selector-label', text: p.label }), el('div', { class: 'fx-selector-row' }, buttons)]);
}

// Click in time with the song; the delay follows the average of the last clicks.
function TapTempo(path, p) {
  let taps = [];
  const b = el('button', { class: 'fx-tap', text: 'TAP TEMPO', title: 'Click in time with the song to set the delay time' });
  b.addEventListener('click', () => {
    const now = performance.now();
    if (taps.length && now - taps.at(-1) > 2500) taps = [];
    taps.push(now);
    taps = taps.slice(-5);
    b.classList.add('hit');
    setTimeout(() => b.classList.remove('hit'), 90);
    if (taps.length < 2 || !known(path)) return;
    const ms = (taps.at(-1) - taps[0]) / (taps.length - 1);
    setParam(path, X32FX.fromUnit(p, Math.min(p.max, ms)));
    b.textContent = `TAP · ${Math.round(60000 / ms)} BPM`;
  });
  return b;
}

// A picture of what the settings do: reverb tail, echoes or the modulation wave.
function FxScreen(scope, def, path) {
  if (!['reverb', 'delay', 'mod'].includes(def.look)) return null;
  const at = (label) => def.params.findIndex((p) => p.label === label);
  const val = (label) => {
    const i = at(label);
    const v = i < 0 ? undefined : state.get(path(i));
    return typeof v === 'number' ? (X32FX.isInt(def.params[i]) ? v : X32FX.toUnit(def.params[i], v)) : undefined;
  };
  const isWave = def.look === 'mod' && at('Speed') >= 0 && def.params[at('Speed')].kind === 'log';
  if (def.look === 'mod' && !isWave) return null;
  const canvas = el('canvas', { class: 'fx-screen' });
  const caption = el('div', { class: 'fx-screen-text' });

  function draw() {
    const { ctx, w, h } = prepCanvas(canvas) || {};
    if (!w) return;
    ctx.clearRect(0, 0, w, h);
    const base = h - 14;
    const color = getComputedStyle(canvas).getPropertyValue('--fx');
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    if (def.look === 'reverb') {
      const i = at('Decay');
      const decay = val('Decay') === undefined ? 0 : val('Decay') * (def.params[i].unit === 's' ? 1000 : 1);
      const pre = val('Pre delay') ?? val('Reverb delay') ?? 0;
      const span = Math.max(1000, (pre + decay) * 1.15);
      const rising = def.name === 'Reverse Reverb';
      const x0 = (pre / span) * w;
      const xEnd = ((pre + decay) / span) * w;
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.moveTo(x0, base);
      for (let x = x0; x <= xEnd; x += 3) {
        const t = (x - x0) / Math.max(1, xEnd - x0);
        ctx.lineTo(x, base - (base - 10) * (rising ? t * t : Math.pow(1 - t, 1.8)));
      }
      ctx.lineTo(xEnd, base);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      ctx.fillRect(0, 10, 3, base - 10);
      caption.textContent = `The tail lasts ${decay >= 1000 ? `${(decay / 1000).toFixed(1)} s` : `${Math.round(decay)} ms`}${pre >= 1 ? `, starting ${Math.round(pre)} ms after the voice` : ''}`;
    } else if (def.look === 'delay') {
      const time = val('Time') ?? 0;
      const feed = (val('Feedback') ?? val('Feed left') ?? val('Feed') ?? 0) / 100;
      const factor = at('Factor L') >= 0 ? X32FX.FACTOR_VALUES[val('Factor L') ?? 4] : 1;
      const step = time * factor;
      const span = Math.max(1500, step * 6);
      ctx.fillRect(0, 10, 4, base - 10);
      let level = 0.8;
      for (let k = 1; k <= 12 && level > 0.03 && step > 0; k++) {
        const x = ((k * step) / span) * w;
        if (x > w) break;
        ctx.globalAlpha = 0.35 + level * 0.65;
        ctx.fillRect(x, base - (base - 10) * level, 4, (base - 10) * level);
        level *= feed;
      }
      ctx.globalAlpha = 1;
      caption.textContent = `An echo every ${Math.round(step)} ms, each ${feed > 0 ? `${Math.round(feed * 100)}% of the last` : 'played once'}`;
    } else {
      const speed = val('Speed') ?? 1;
      const depth = (val('Depth') ?? val('Depth L') ?? 50) / 100;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 2) {
        const y = h / 2 - 4 + Math.sin((x / w) * 4 * speed * 2 * Math.PI) * (h / 2 - 14) * depth;
        if (x) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
      caption.textContent = `Moves ${speed >= 1 ? `${speed.toFixed(1)} times a second` : `once every ${(1 / speed).toFixed(1)} s`}`;
    }
  }
  scope.watchAll(def.params.map((_, i) => path(i)), () => requestAnimationFrame(draw));
  const ro = new ResizeObserver(draw);
  ro.observe(canvas);
  scope.add(() => ro.disconnect());
  return el('div', { class: 'fx-screen-box' }, [canvas, caption]);
}

// 31 faders and a master. Dragging sideways across them draws the curve.
function GraphicEq(scope, def, path, side) {
  const cols = [];
  const setDb = (i, db) => known(path(i)) && setParam(path(i), clamp01((Math.round(db * 2) / 2 + 15) / 30));
  for (let i = side.from; i < side.to; i++) {
    const p = def.params[i];
    const master = i === side.to - 1;
    const fill = el('div', { class: 'geq-fill' });
    const cap = el('div', { class: 'geq-cap' });
    const track = el('div', { class: 'geq-track' }, [fill, cap]);
    const out = el('div', { class: 'geq-db' });
    const col = el('div', { class: `geq-band${master ? ' geq-master' : ''}`, 'data-i': i, title: `${master ? 'Master' : `${p.label} Hz`} · drag · mouse wheel moves 0.5 dB · double-click for 0` }, [out, track, el('div', { class: 'geq-label', text: p.label })]);
    scope.watch(path(i), (v) => {
      const val = typeof v === 'number' ? v : 0.5;
      col.style.setProperty('--v', val);
      const db = val * 30 - 15;
      out.textContent = typeof v === 'number' ? (Math.abs(db) < 0.05 ? '0' : `${db > 0 ? '+' : ''}${db.toFixed(1).replace('.0', '')}`) : '—';
      col.classList.toggle('moved', Math.abs(db) >= 0.05);
    });
    col.addEventListener('dblclick', () => setDb(i, 0));
    col.addEventListener('wheel', (e) => {
      e.preventDefault();
      const v = state.get(path(i));
      if (typeof v === 'number') setDb(i, v * 30 - 15 - Math.sign(e.deltaY) * 0.5);
    }, { passive: false });
    cols.push(col);
  }
  const box = el('div', { class: 'geq' }, cols);
  box.addEventListener('pointerdown', (e) => {
    const start = e.target.closest('.geq-band');
    if (!start) return;
    const master = start.classList.contains('geq-master');
    const paths = cols.map((_, k) => path(side.from + k));
    const move = (ev) => {
      const col = master ? start : cols.slice(0, -1).find((c) => {
        const r = c.getBoundingClientRect();
        return ev.clientX >= r.left && ev.clientX < r.right;
      });
      if (!col) return;
      const r = col.querySelector('.geq-track').getBoundingClientRect();
      const db = 15 - clamp01((ev.clientY - r.top) / r.height) * 30;
      setDb(Number(col.dataset.i), Math.abs(db) < 0.8 ? 0 : db); // settles on 0
    };
    let moved = false;
    beginDrag(e, box, paths, (ev) => {
      if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return;
      moved = true;
      move(ev);
    });
  });
  const flat = el('button', { class: 'ghost', text: 'Make flat', onclick: () => confirmDialog('Make this EQ flat?', `Every band${side.title ? ` of side ${side.title}` : ''} goes back to 0 dB. You will hear it at once.`, 'Make flat', () => cols.forEach((_, k) => setDb(side.from + k, 0))) });
  return el('div', { class: 'fx-side' }, [el('div', { class: 'geq-head' }, [el('span', { class: 'fx-side-title', text: side.title ? `Side ${side.title}` : 'Left + right' }), flat]), box]);
}

// Slots 1-4: what feeds the effect, and how much of it comes back into the mix.
function FxFeed(scope, n) {
  const feed = ['l', 'r'].map((side) => {
    const p = X32.fxSourcePath(n, side);
    const sel = el('select', {}, X32FX.SOURCES.map((_, i) => el('option', { value: i })));
    scope.watchAll(X32.strips('bus').map((b) => b.name), () => {
      [...sel.options].forEach((o, i) => {
        const bus = i >= 1 && i <= 16 ? X32.STRIP_BY_ID[`bus${i}`] : null;
        o.textContent = bus && nameOf(bus) !== bus.defaultName ? `${X32FX.SOURCES[i]} · ${nameOf(bus)}` : X32FX.SOURCES[i];
      });
    });
    sel.addEventListener('change', () => known(p) && setParam(p, Number(sel.value)));
    scope.watch(p, (v) => {
      sel.disabled = typeof v !== 'number';
      if (typeof v === 'number') sel.value = v;
    });
    return el('label', { class: 'select' }, [el('span', { class: 'slider-label', text: side === 'l' ? 'Left' : 'Right' }), sel]);
  });
  const returns = fxReturns(n).map((s, k) => {
    load([s.on, s.fader]);
    return el('div', { class: 'fx-return' }, [Toggle(scope, s.on, 'MUTE', { invert: true, cls: 'mute' }), Slider(scope, s.fader, 'fader', { label: k ? 'Right' : 'Left', def: 0.75 })]);
  });
  return el('div', { class: 'fx-feed' }, [
    el('div', { class: 'section' }, [el('div', { class: 'section-title', text: 'What goes into this effect' }), el('div', { class: 'section-body' }, feed)]),
    el('div', { class: 'section fx-returns' }, [el('div', { class: 'section-title', text: 'How much comes back into the main mix' }), ...returns]),
  ]);
}

function openFxPicker(n) {
  const allowed = X32FX.typesFor(n);
  const cur = X32FX.codeOf(n, state.get(X32.fxTypePath(n)));
  const close = () => dlg.remove();
  const pick = (code) => {
    if (code === cur) return close();
    confirmDialog(`Change FX ${n} to ${X32FX.FX[code].name}?`, `${fxTypeName(n)} is replaced at once, with the new effect’s starting settings. ${fxUseText(n)}. Save a preset first if you want to come back to it.`, 'Change effect', () => {
      close();
      const p = X32.fxTypePath(n);
      if (known(p)) setParam(p, allowed.indexOf(code));
    });
  };
  const groups = X32FX.FAMILIES.map(([title, codes]) => {
    const list = codes.filter((c) => allowed.includes(c));
    return list.length ? el('div', {}, [el('div', { class: 'pick-title', text: title }), el('div', { class: 'fx-pick-grid' }, list.map((c) => el('button', { class: `fx-pick${c === cur ? ' active' : ''}`, 'data-look': X32FX.FX[c].look, text: X32FX.FX[c].name, onclick: () => pick(c) })))]) : null;
  });
  const dlg = el('div', { class: 'modal-back', onclick: (e) => e.target === dlg && close() }, [
    el('div', { class: 'modal' }, [
      el('div', { class: 'modal-head' }, [el('strong', { text: `Choose the effect for FX ${n}` }), n > 4 ? el('span', { class: 'hint', text: 'Slots 5–8 can’t run reverbs or delays on this console.' }) : null]),
      el('div', { class: 'modal-body' }, groups),
      el('div', { class: 'modal-foot' }, [el('button', { class: 'ghost', text: 'Cancel', onclick: close })]),
    ]),
  ]);
  document.body.append(dlg);
}

// Effect presets use the same dialog as channel presets.
function openFxPresets(n) {
  const code = X32FX.codeOf(n, state.get(X32.fxTypePath(n)));
  const def = X32FX.FX[code];
  if (!def) return;
  const paths = def.params.map((_, i) => X32.fxParPath(n, i + 1));
  openPresetDialog({
    key: 'fxPresets',
    title: `${def.name} presets`,
    group: code,
    example: 'Worship vocals',
    saveHint: `Saves how FX ${n} is set now.`,
    read: async () => {
      await readConsole(paths);
      return paths.every((p) => known(p)) ? paths.map((p) => state.get(p)) : null;
    },
    applyText: () => `FX ${n} (${def.name}) changes to this preset at once.`,
    write: (values) => {
      if (X32FX.codeOf(n, state.get(X32.fxTypePath(n))) !== code) return toast('This slot holds a different effect now');
      paths.forEach((p, i) => typeof values[i] === 'number' && setParam(p, values[i]));
    },
  });
}
