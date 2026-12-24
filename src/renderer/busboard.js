/* global X32, LevelMath, state, store, el, $, makeScope, loadJson, nameOf, groupMuted, known, load, setParam, stepFaderDb, tracks, powerMean, streamActivity, sermon, connState, currentView, currentBus:writable, showView, revealStrip, openSermonSetup, confirmDialog, toast, livePos */
'use strict';
// ---------------------------------------------------------------------------
// Bus levels: every wedge / monitor / bus against its own target, with one set
// of targets for worship and one for the sermon. Only shows; nothing pops up,
// and a fader moves only when its − / + is clicked.
// ---------------------------------------------------------------------------
const BOARD_PARTS = { song: 'Worship', speech: 'Sermon' };
const BOARD_WINDOW = 20; // average over the last 10 s, so pauses between words don't count
const BOARD_PART_MS = 5000; // worship / sermon must hold this long before the targets change
const BOARD_STEADY_MS = 2000;
const BOARD_STRIPS = [...X32.strips('bus'), X32.STRIP_BY_ID.main1, X32.STRIP_BY_ID.mono1, ...X32.strips('mtx')];
let board = null; // {mode, hidden: [ids], targets: {id: {song, speech}}}; a target of null = not used in that part
const boardPart = { now: 'song', pending: null, since: 0 };
const boardShown = new Map(); // id -> {key, pending, since}: what the card says, kept steady
let boardScope = null;
let boardEls = null;
let boardUndo = null;

function boardCfg() {
  board ||= { mode: 'auto', hidden: ['mono1', ...X32.strips('mtx').map((s) => s.id)], targets: {}, ...loadJson('busBoard', {}) };
  return board;
}
const saveBoard = () => store.setItem('busBoard', JSON.stringify(board));
const boardStrips = () => BOARD_STRIPS.filter((s) => !boardCfg().hidden.includes(s.id));
const boardCanDetect = () => sermon.channels.length > 0 && sermon.music.length > 0;
const boardTarget = (id) => boardCfg().targets[id]?.[boardPart.now];

function setBoardTarget(id, db) {
  (board.targets[id] ||= {})[boardPart.now] = db;
  saveBoard();
  refreshBoard();
}

function boardLevel(s) {
  const heard = tracks.get(s.id).hist.slice(-BOARD_WINDOW).filter((d) => d > LevelMath.SILENT_DB);
  return heard.length >= 3 ? powerMean(heard) : -Infinity;
}

function boardTick() {
  const { mode } = boardCfg();
  const now = Date.now();
  if (mode !== 'auto') boardPart.now = mode;
  else if (connState === 'connected' && boardCanDetect()) {
    const kind = streamActivity();
    if (kind !== boardPart.pending) Object.assign(boardPart, { pending: kind, since: now });
    if (kind && now - boardPart.since >= BOARD_PART_MS) boardPart.now = kind; // silence keeps the last part
  }
  if (currentView === 'buses') refreshBoard();
}
setInterval(boardTick, 500);

function renderBoard() {
  boardScope?.dispose();
  boardScope = makeScope();
  boardCfg();
  boardShown.clear();
  const strips = boardStrips();
  load(strips.flatMap((s) => [s.name, s.on, s.fader, s.grpMute].filter(Boolean)));
  const e = (boardEls = { cards: new Map() });
  e.sum = el('div', { class: 'bb-sum' });
  e.part = el('div', { class: 'hint' });
  e.save = el('button', { class: 'primary', onclick: saveBoardNow });
  e.undo = el('button', { class: 'ghost', text: 'Undo', onclick: undoBoardSave });
  const modes = [['auto', 'Detect'], ['song', 'Worship'], ['speech', 'Sermon']];
  $('busesView').replaceChildren(
    el('div', { class: 'stream-card' }, [
      el('div', { class: 'stream-head' }, [
        el('div', { class: 'bb-top' }, [e.sum, e.part]),
        el('div', { class: 'segmented' }, modes.map(([m, text]) => el('button', { class: board.mode === m ? 'active' : '', text, onclick: () => setBoardMode(m) }))),
      ]),
      el('div', { class: 'bb-tools' }, [
        e.save,
        e.undo,
        el('span', { class: 'hint', text: 'Click it when everyone is happy with their sound.' }),
        el('button', { class: 'ghost bb-choose', text: 'Choose buses…', onclick: openBoardChooser }),
      ]),
    ]),
    strips.length ? el('div', { class: 'bb-grid' }, strips.map(BoardCard)) : el('div', { class: 'empty-note', text: 'No buses chosen. Click “Choose buses…”.' }),
  );
  boardTick();
  refreshBoard();
}

function setBoardMode(mode) {
  board.mode = mode;
  saveBoard();
  if (mode === 'auto' && !boardCanDetect()) openSermonSetup(false);
  Object.assign(boardPart, { pending: null, since: Date.now() });
  boardTick();
  renderBoard();
}

function BoardCard(s) {
  const c = { s, word: el('div', { class: 'bb-word' }), zone: el('div', { class: 'bb-zone' }), fill: el('div', { class: 'bb-fill' }), num: el('span', { class: 'hint' }), target: el('strong'), fader: el('strong') };
  const name = el('button', { class: 'bb-name', title: 'Open this mix', onclick: () => {
    if (s.kind !== 'bus') return revealStrip(s.id);
    currentBus = s.n;
    showView('sends');
  } });
  boardScope.watch(s.name, () => {
    const n = nameOf(s);
    name.replaceChildren(el('span', { text: n }), n === s.defaultName ? '' : el('span', { class: 'hint', text: s.defaultName }));
  });
  boardScope.watch(s.fader, (v) => { c.fader.textContent = typeof v === 'number' ? X32.fmtDb(X32.faderToDb(v)) : '—'; });
  const step = (text, title, fn) => el('button', { class: 'ghost bb-step', text, title, 'aria-label': title, onclick: fn });
  const move = (d) => () => known(s.fader) && setParam(s.fader, Math.max(0, Math.min(1, stepFaderDb(state.get(s.fader), d))));
  const aim = (d) => () => {
    const t = boardTarget(s.id);
    const from = typeof t === 'number' ? t : Math.round(boardLevel(s));
    setBoardTarget(s.id, Math.max(-50, Math.min(-3, (Number.isFinite(from) ? from : -20) + (typeof t === 'number' ? d : 0))));
  };
  c.unused = el('button', { class: 'toggle bb-unused', text: 'Not used', onclick: () => {
    if (boardTarget(s.id) !== null) return setBoardTarget(s.id, null);
    delete board.targets[s.id][boardPart.now];
    saveBoard();
    refreshBoard();
  } });
  c.el = el('div', { class: 'bb-card' }, [
    el('div', { class: 'bb-head' }, [name, c.word]),
    el('div', { class: 'bb-meter' }, [c.zone, c.fill]),
    el('div', { class: 'bb-line' }, [c.num, c.unused]),
    el('div', { class: 'bb-controls' }, [
      el('div', { class: 'bb-ctl' }, [el('span', { class: 'hint', text: 'Target' }), step('−', 'Target 1 dB lower', aim(-1)), c.target, step('+', 'Target 1 dB higher', aim(1))]),
      el('div', { class: 'bb-ctl' }, [el('span', { class: 'hint', text: 'Fader' }), step('−', 'Fader 1 dB down', move(-1)), c.fader, step('+', 'Fader 1 dB up', move(1))]),
    ]),
  ]);
  boardEls.cards.set(s.id, c);
  return c.el;
}

const BOARD_WORDS = {
  low: (o) => `Low by ${Math.round(-o)} dB`,
  high: (o) => `High by ${Math.round(o)} dB`,
  good: () => 'Good',
  silent: () => 'Silent',
  muted: () => 'Muted',
  unused: () => 'Not used',
  none: () => 'No target yet',
  offline: () => '—',
};

function refreshBoard() {
  const e = boardEls;
  if (!e || currentView !== 'buses') return;
  const live = connState === 'connected';
  const now = Date.now();
  const part = BOARD_PARTS[boardPart.now];
  const lists = { low: [], high: [], silent: [], muted: [], good: [], none: [] };
  for (const [id, c] of e.cards) {
    const s = c.s;
    const level = live ? boardLevel(s) : -Infinity;
    const target = boardTarget(id);
    const muted = state.get(s.on) === 0 || groupMuted(s);
    const st = live ? LevelMath.busStatus({ level, target, muted }) : { key: 'offline', off: 0 };
    // Keep the word steady: a new one has to hold for two seconds. (Muting shows at once.)
    let m = boardShown.get(id);
    if (!m) boardShown.set(id, (m = { key: st.key, pending: st.key, since: now }));
    if (st.key !== m.pending) Object.assign(m, { pending: st.key, since: now });
    if (now - m.since >= BOARD_STEADY_MS || !['low', 'high', 'good', 'silent'].includes(st.key) || !['low', 'high', 'good', 'silent'].includes(m.key)) m.key = st.key;
    const off = m.key === 'low' ? Math.min(st.off, -LevelMath.BUS_OK_DB) : m.key === 'high' ? Math.max(st.off, LevelMath.BUS_OK_DB) : 0;
    c.word.textContent = BOARD_WORDS[m.key](off);
    c.el.dataset.st = m.key;
    lists[m.key]?.push(nameOf(s));
    c.fill.style.width = `${livePos(level) * 100}%`;
    const has = typeof target === 'number';
    c.zone.hidden = !has;
    if (has) {
      const from = livePos(target - LevelMath.BUS_OK_DB);
      c.zone.style.left = `${from * 100}%`;
      c.zone.style.width = `${(livePos(target + LevelMath.BUS_OK_DB) - from) * 100}%`;
    }
    c.num.textContent = level > LevelMath.SILENT_DB ? `Now ${level.toFixed(0)} dB` : 'No sound';
    c.target.textContent = has ? `${target}` : '—';
    c.unused.classList.toggle('on', target === null);
    c.unused.title = `This bus is not needed during ${part.toLowerCase()}`;
  }
  const bits = [['low', 'Low'], ['high', 'High'], ['silent', 'Silent'], ['muted', 'Muted']].filter(([k]) => lists[k].length);
  e.sum.replaceChildren(
    ...(!live ? [el('span', { text: 'Not connected' })]
      : bits.length ? bits.map(([k, t]) => el('span', { class: `bb-chip ${k}` }, [el('strong', { text: `${t}: ` }), lists[k].join(', ')]))
        : [el('span', { class: 'bb-chip good', text: lists.good.length ? 'Everything is at its target' : `No ${part.toLowerCase()} targets saved yet` })]),
  );
  e.part.textContent = board.mode === 'auto' && !boardCanDetect()
    ? `Showing ${part.toLowerCase()} targets. To switch by itself, choose the speaking mics and band in Live stream setup.`
    : `Showing ${part.toLowerCase()} targets${board.mode === 'auto' ? ', switched by what the app hears' : ''}.${lists.none.length && lists.good.length + bits.length ? ` ${lists.none.length} without a target.` : ''}`;
  e.save.textContent = `Save levels now as ${part.toLowerCase()} targets`;
  e.save.disabled = !live;
  e.undo.hidden = !boardUndo;
}

// Take what is playing now as the targets. Silent, muted and unused buses keep theirs.
function saveBoardNow() {
  const part = boardPart.now;
  const take = boardStrips()
    .filter((s) => state.get(s.on) === 1 && !groupMuted(s) && board.targets[s.id]?.[part] !== null)
    .map((s) => [s.id, Math.round(boardLevel(s))])
    .filter(([, l]) => Number.isFinite(l));
  if (!take.length) return toast('No sound on these buses right now');
  const go = () => {
    boardUndo = JSON.stringify(board.targets);
    for (const [id, l] of take) (board.targets[id] ||= {})[part] = Math.max(-50, Math.min(-3, l));
    saveBoard();
    refreshBoard();
  };
  if (!take.some(([id]) => typeof board.targets[id]?.[part] === 'number')) return go();
  confirmDialog(`Replace the ${BOARD_PARTS[part].toLowerCase()} targets?`, `The levels playing now become the targets for ${take.length} ${take.length === 1 ? 'bus' : 'buses'}. Buses without sound keep theirs.`, 'Replace', go);
}

function undoBoardSave() {
  if (!boardUndo) return;
  board.targets = JSON.parse(boardUndo);
  boardUndo = null;
  saveBoard();
  refreshBoard();
}

function openBoardChooser() {
  const close = () => { dlg.remove(); renderBoard(); };
  const dlg = el('div', { class: 'modal-back', onclick: (e) => e.target === dlg && close() }, [
    el('div', { class: 'modal narrow' }, [
      el('div', { class: 'modal-head' }, [el('strong', { text: 'Which buses do you want to see?' })]),
      el('div', { class: 'modal-body' }, [el('div', { class: 'bb-pick' }, BOARD_STRIPS.map((s) => {
        const b = el('button', { class: `toggle${board.hidden.includes(s.id) ? '' : ' on'}`, text: nameOf(s) === s.defaultName ? s.defaultName : `${s.defaultName} · ${nameOf(s)}` });
        b.addEventListener('click', () => {
          board.hidden = board.hidden.includes(s.id) ? board.hidden.filter((x) => x !== s.id) : [...board.hidden, s.id];
          b.classList.toggle('on', !board.hidden.includes(s.id));
          saveBoard();
        });
        return b;
      }))]),
      el('div', { class: 'modal-foot' }, [el('button', { class: 'primary', text: 'Done', onclick: close })]),
    ]),
  ]);
  load(BOARD_STRIPS.map((s) => s.name)).then(() => {});
  document.body.append(dlg);
}
