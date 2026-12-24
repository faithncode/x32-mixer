/* global X32, state, store, el, $, nameOf, known, load, loadAll, readConsole, ensureWrites, setParam, toast, confirmDialog, loadJson, connState, connHost, busGroups, mutedMembers, outro, outroActive, srcStrip, meterValues, currentView, SEND_TOL, SEND_SOURCES, currentBus, renderSends, renderMixer, renderLayerBar, renderBusBar, dragging */
'use strict';
// ---------------------------------------------------------------------------
// Mixing tools: presets, copying a monitor mix, faders that move together, DCA
// spill and the live spectrum. Presets and gangs live in this app only.
// ---------------------------------------------------------------------------

// ---- Presets (channels, effects, monitor mixes) ----------------------------
// Each kind keeps one list in the settings file: [{id, name, group, values}].
// `group` says what a preset fits (a strip kind or an effect); others are hidden.
function openPresetDialog({ key, title, group, saveHint, read, write, applyText, choices, top, example = 'Pastor lapel' }) {
  let list = loadJson(key, []);
  const persist = () => store.setItem(key, JSON.stringify(list));
  const picked = new Set((choices || []).map((c) => c.id));
  const body = el('div', { class: 'modal-body' });
  const close = () => dlg.remove();
  const name = el('input', { placeholder: `Name, for example “${example}”`, maxlength: 40 });
  const save = async () => {
    const n = name.value.trim();
    if (!n) return name.focus();
    if (connState !== 'connected') return toast('Connect to the console first');
    const values = await read();
    if (!values) return toast('Couldn’t read everything from the console; nothing saved');
    const same = list.find((p) => p.group === group && p.name.toLowerCase() === n.toLowerCase());
    const store_ = () => {
      if (same) same.values = values;
      else list.push({ id: Math.random().toString(36).slice(2, 9), name: n, group, values });
      persist();
      name.value = '';
      render();
      toast(`Saved “${n}”`);
    };
    if (same) confirmDialog(`Replace “${same.name}”?`, 'A preset with this name exists already.', 'Replace', store_);
    else store_();
  };
  name.addEventListener('keydown', (e) => e.key === 'Enter' && save());
  function render() {
    const mine = list.filter((p) => p.group === group).sort((a, b) => a.name.localeCompare(b.name));
    body.replaceChildren(
      ...[
        top ? top(close) : null,
        el('div', { class: 'pick-title', text: 'Save' }),
        el('div', { class: 'preset-save' }, [name, el('button', { class: 'primary', text: 'Save', onclick: save })]),
        el('div', { class: 'hint', text: `${saveHint} Kept on this computer.` }),
        el('div', { class: 'pick-title', text: 'Load' }),
        choices ? el('div', { class: 'preset-scope' }, [el('span', { class: 'hint', text: 'Load only:' }), ...choices.map((c) => el('button', { class: `toggle pick${picked.has(c.id) ? ' on' : ''}`, text: c.label, onclick: () => { if (!picked.delete(c.id)) picked.add(c.id); render(); } }))]) : null,
        mine.length ? null : el('div', { class: 'hint', text: 'Nothing saved yet.' }),
        ...mine.map((p) => el('div', { class: 'preset-row' }, [
          el('span', { class: 'preset-name', text: p.name }),
          el('button', { text: 'Load', disabled: Boolean(choices) && !picked.size, onclick: () => {
            if (connState !== 'connected') return toast('Connect to the console first');
            confirmDialog(`Load “${p.name}”?`, applyText(picked), 'Load', () => { close(); write(p.values, picked, p.name); });
          } }),
          el('button', { class: 'ghost danger-text', text: 'Delete', onclick: () => confirmDialog(`Delete “${p.name}”?`, 'This preset is removed from this computer.', 'Delete', () => { list = list.filter((x) => x !== p); persist(); render(); }) }),
        ])),
      ].filter(Boolean),
    );
  }
  render();
  const dlg = el('div', { class: 'modal-back', onclick: (e) => e.target === dlg && close() }, [
    el('div', { class: 'modal narrow' }, [el('div', { class: 'modal-head' }, [el('strong', { text: title })]), body, el('div', { class: 'modal-foot' }, [el('button', { class: 'ghost', text: 'Close', onclick: close })])]),
  ]);
  document.body.append(dlg);
}

const PRESET_SECTIONS = [
  { id: 'eq', label: 'EQ', has: (c) => c.eqBands },
  { id: 'dyn', label: 'Compressor', has: (c) => c.dyn },
  { id: 'gate', label: 'Gate', has: (c) => c.gate },
  { id: 'preamp', label: 'Trim & low cut', has: (c) => c.preamp },
];

function openChannelPresets(s) {
  const sufs = X32.copyableSuffixes(s);
  const choices = PRESET_SECTIONS.filter((x) => x.has(s.caps));
  openPresetDialog({
    key: 'chPresets',
    title: `${nameOf(s)}: channel presets`,
    group: s.kind,
    saveHint: `Saves ${nameOf(s)}’s EQ, compressor, gate, trim and low cut.`,
    choices,
    read: async () => {
      const paths = sufs.map((x) => s.prefix + x);
      await readConsole(paths); // what the console has now, not what was last shown
      return (await loadAll(paths)) ? Object.fromEntries(sufs.map((x) => [x, state.get(s.prefix + x)])) : null;
    },
    applyText: (picked) => `${nameOf(s)} gets the saved ${choices.filter((c) => picked.has(c.id)).map((c) => c.label).join(', ')}. Its level, mute, pan, monitor sends, name and preamp gain stay as they are.`,
    write: async (values, picked, name) => {
      const use = sufs.filter((x) => x in values && picked.has(x.split('/')[1]));
      const failed = await ensureWrites(use.map((x) => [s.prefix + x, values[x]]));
      toast(failed.length ? `The console didn’t confirm ${failed.length} setting${failed.length === 1 ? '' : 's'}; check ${nameOf(s)}` : `Loaded “${name}” on ${nameOf(s)}`);
    },
  });
}

// ---- Monitor mixes: copy one to another, save and load ----------------------
let mixUndo = null; // {bus, host, mix, name}

const mixPaths = (bus) => SEND_SOURCES().flatMap((s) => [X32.sendLevel(s, bus), X32.sendOn(s, bus)]);

/** The operator's mix on a bus: level and on/off per input, seeing through mix mutes. */
async function readMix(bus) {
  await readConsole(mixPaths(bus));
  if (!(await loadAll(mixPaths(bus)))) return null;
  const { savedOn } = busGroups(bus);
  return Object.fromEntries(SEND_SOURCES().map((s) => [s.id, { level: state.get(X32.sendLevel(s, bus)), on: s.id in savedOn ? savedOn[s.id] : state.get(X32.sendOn(s, bus)) }]));
}

// Writing over a bus that something else is holding would undo its mutes.
function mixBlocked(bus) {
  if (outroActive() && outro.bus === bus) return 'End of service is running on this mix. Click Back to live first.';
  if (mutedMembers(busGroups(bus)).size) return 'A mix mute group or mix DCA is muted on this mix. Unmute it first.';
  return null;
}

async function writeMix(bus, mix, what) {
  const name = nameOf(X32.STRIP_BY_ID[`bus${bus}`]);
  const blocked = mixBlocked(bus);
  if (blocked) return toast(blocked);
  const before = await readMix(bus);
  if (!before) return toast('Couldn’t read the mix from the console; nothing changed');
  mixUndo = { bus, host: connHost, mix: before, name };
  // Off first and levels before on, so nothing is briefly louder than either mix.
  const src = SEND_SOURCES().filter((s) => mix[s.id]);
  const off = src.filter((s) => mix[s.id].on === 0).map((s) => [X32.sendOn(s, bus), 0]);
  const failed = [
    ...(await ensureWrites(off)),
    ...(await ensureWrites(src.map((s) => [X32.sendLevel(s, bus), mix[s.id].level]))),
    ...(await ensureWrites(src.filter((s) => mix[s.id].on === 1).map((s) => [X32.sendOn(s, bus), 1]))),
  ];
  toast(failed.length ? `The console didn’t confirm ${failed.length} send${failed.length === 1 ? '' : 's'} on ${name}; check that mix` : `${what} ${name}`);
}

function openMixTools(bus) {
  const target = X32.STRIP_BY_ID[`bus${bus}`];
  openPresetDialog({
    key: 'mixPresets',
    title: `${nameOf(target)}: copy or save this mix`,
    group: 'mix',
    example: 'Drummer, Sunday',
    saveHint: `Saves every input’s level and on/off in ${nameOf(target)}.`,
    read: () => readMix(bus),
    applyText: () => `Every input’s level and on/off in ${nameOf(target)} is replaced, and you will hear it at once. The bus fader stays where it is. You can undo it here.`,
    write: (mix, _picked, name) => writeMix(bus, mix, `Loaded “${name}” into`),
    top: (close) => {
      const from = el('select', {}, X32.strips('bus').filter((b) => b.n !== bus).map((b) => el('option', { value: b.n, text: nameOf(b) })));
      const undo = mixUndo && mixUndo.bus === bus && mixUndo.host === connHost ? mixUndo : null;
      return el('div', { class: 'mix-copy' }, [
        el('div', { class: 'pick-title', text: 'Copy from another mix' }),
        el('div', { class: 'preset-save' }, [from, el('button', { class: 'primary', text: 'Copy here', onclick: () => {
          const src = X32.STRIP_BY_ID[`bus${from.value}`];
          if (connState !== 'connected') return toast('Connect to the console first');
          confirmDialog(`Copy ${nameOf(src)} to ${nameOf(target)}?`, `Every input’s level and on/off in ${nameOf(target)} is replaced, and you will hear it at once. The bus fader stays where it is. You can undo it here.`, 'Copy mix', async () => {
            close();
            const mix = await readMix(src.n);
            if (!mix) return toast('Couldn’t read that mix from the console; nothing changed');
            await writeMix(bus, mix, `Copied ${nameOf(src)} to`);
          });
        } })]),
        undo ? el('button', { class: 'ghost', text: 'Undo the last change to this mix', onclick: () => { close(); writeMix(bus, undo.mix, 'Put back'); } }) : null,
      ]);
    },
  });
}

// ---- Move together (gang) ----------------------------------------------------
// While on, clicking strip names picks them; moving one picked fader moves the
// others by the same number of dB, and MUTE / ON follows too. Balance is kept
// even when some reach the top or bottom, until something else moves them.
const gang = { on: false, view: null, ids: new Set(), base: new Map(), wrote: new Map() };

const gangKeys = (s) => (currentView === 'sends' ? { fader: s.kind === 'bus' ? s.fader : X32.sendLevel(s, currentBus), on: s.kind === 'bus' ? s.on : X32.sendOn(s, currentBus) } : { fader: s.fader, on: s.on });
const gangHas = (id) => gang.on && gang.ids.has(id);

function setGang(on) {
  Object.assign(gang, { on, view: currentView });
  gang.ids.clear();
  gang.base.clear();
  document.body.classList.toggle('ganging', on);
  if (on) toast('Click the names of the channels that should move together');
  if (currentView === 'sends') renderBusBar();
  else renderLayerBar();
  if (currentView === 'sends') renderSends();
  else renderMixer();
}

function toggleGang(id) {
  if (!gang.ids.delete(id)) gang.ids.add(id);
  gang.base.clear();
  for (const e of document.querySelectorAll('[data-strip]')) e.classList.toggle('ganged', gangHas(e.dataset.strip));
}

/** A picked fader was moved by the operator to `v`. */
function gangFader(path, v) {
  const members = [...gang.ids].map((id) => gangKeys(srcStrip(id)).fader).filter((p) => known(p));
  if (!members.includes(path)) return;
  const stale = members.length !== gang.base.size || members.some((p) => !gang.base.has(p) || Math.abs(gang.wrote.get(p) - state.get(p)) > SEND_TOL);
  if (stale) {
    gang.base = new Map(members.map((p) => [p, X32.faderToDb(state.get(p))]));
    gang.wrote = new Map(members.map((p) => [p, state.get(p)]));
  }
  const lead = gang.base.get(path);
  gang.wrote.set(path, v);
  if (lead === -Infinity) {
    gang.base.clear(); // it had no level to compare with: only this one moves
    return;
  }
  const db = X32.faderToDb(v);
  for (const p of members) {
    if (p === path) continue;
    const from = gang.base.get(p);
    const next = db === -Infinity || from === -Infinity ? 0 : X32.dbToFader(Math.min(10, from + db - lead));
    gang.wrote.set(p, next);
    if (Math.abs(next - state.get(p)) > 1e-6) setParam(p, next);
  }
}
function gangSwitch(path, v) {
  const keys = [...gang.ids].map((id) => gangKeys(srcStrip(id)).on);
  if (keys.includes(path)) for (const p of keys) if (p !== path && known(p) && state.get(p) !== v) setParam(p, v);
}

const GangButton = () => el('button', { class: gang.on ? 'active' : '', text: gang.on ? 'Done moving together' : 'Move together', title: 'Pick several channels and move their faders as one', onclick: () => setGang(!gang.on) });

// ---- DCA spill ---------------------------------------------------------------
// Show only the channels a DCA controls. mixer: console DCA number; sends: mix DCA id.
const spill = { mixer: null, sends: null };
const SPILL_KINDS = ['ch', 'auxin', 'fxrtn', 'bus'];
const spillSources = () => SPILL_KINDS.flatMap((k) => X32.strips(k));

async function spillDca(n) {
  await loadAll(spillSources().map((s) => s.grpDca), 1500);
  spill.mixer = n;
  renderLayerBar();
  renderMixer();
}
const spillMembers = (n) => spillSources().filter((s) => (state.get(s.grpDca) | 0) & (1 << (n - 1)));

function spillMix(id) {
  spill.sends = id;
  renderBusBar();
  renderSends();
}

// ---- Live spectrum -----------------------------------------------------------
// The console has one analyzer, so this points it at the open channel and puts
// it back afterwards. The data flows only while the EQ is open with it on.
const rta = { owner: null, previous: null, level: new Array(100).fill(-128) };
const spectrumOn = () => store.getItem('spectrum') === 'true';

async function rtaFollow(scope, s) {
  const src = X32.rtaSourceOf(s);
  if (!spectrumOn() || src === null || connState !== 'connected') return;
  let live = true;
  scope.add(() => {
    live = false;
    // Give the next panel a moment to take over before letting go.
    setTimeout(() => rta.owner === scope && rtaRelease(), 50);
  });
  rta.owner = scope;
  if (rta.previous === null) {
    const got = await readConsole([X32.RTA_SOURCE_PATH]);
    if (!live || rta.owner !== scope) return;
    rta.previous = got.get(X32.RTA_SOURCE_PATH) ?? src;
  }
  rta.level.fill(-128);
  window.x32.setRta(true);
  window.x32.command('/-action/setrtasrc', [{ type: 'i', value: src }]);
}
function rtaRelease() {
  window.x32.setRta(false);
  if (rta.previous !== null) window.x32.command('/-action/setrtasrc', [{ type: 'i', value: rta.previous }]);
  Object.assign(rta, { previous: null, owner: null });
}

function drawSpectrum(ctx, w, h, xOfF) {
  const v = meterValues[X32.RTA_BANK];
  if (!v || !v.length) return;
  ctx.fillStyle = 'rgba(79,209,197,0.28)';
  for (let i = 0; i < 100; i++) {
    rta.level[i] = Math.max(v[i] ?? -128, rta.level[i] - 0.5); // falls slowly, easier to read
    const x = xOfF(X32.RTA_BANDS[i], w);
    const top = Math.max(0, Math.min(1, (rta.level[i] + 80) / 75)) * h;
    ctx.fillRect(x, h - top, Math.max(1, w / 100 - 1), top);
  }
}
