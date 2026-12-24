/* global X32, state, el, $, makeScope, MeterFrom, meterValues, nameOf, connState, sermon, stream, prepCanvas, revealStrip, toast, currentView, streamStrip, srcStrip */
'use strict';
// ---------------------------------------------------------------------------
// Levels: every meter on one screen, and the service recorder (off by default).
// ---------------------------------------------------------------------------
const REC_PARTS = ['Welcome', 'Worship', 'Bible reading', 'Sermon', 'Prayer', 'Announcements', 'Closing'];
let levelsScope = null;
let recStatus = { on: false };
let recListEl = null;

const fmtSpan = (sec) => {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  return `${h ? `${h}:` : ''}${String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`;
};

function renderLevels() {
  levelsScope?.dispose();
  levelsScope = makeScope();
  const bank = (title, strips) =>
    el('div', { class: 'mb-group' }, [
      el('div', { class: 'section-title', text: title }),
      el('div', { class: 'mb-row' }, strips.map((s) => {
        const name = el('span', { class: 'mb-name' });
        levelsScope.watch(s.name, () => { name.textContent = nameOf(s); });
        const read = s.kind === 'main' ? () => Math.max(meterValues[2][22] || 0, meterValues[2][23] || 0) : () => meterValues[s.meter[0]][s.meter[1]] || 0;
        const col = el('button', { class: 'mb-col', title: `Open ${s.defaultName}`, onclick: () => revealStrip(s.id) }, [MeterFrom(levelsScope, read), el('span', { class: 'mb-num', text: s.kind === 'main' ? 'LR' : s.kind === 'mono' ? 'M' : String(s.n) }), name]);
        levelsScope.watch(s.on, (v) => col.classList.toggle('muted', v === 0));
        return col;
      })),
    ]);
  $('levelsView').replaceChildren(
    RecorderCard(),
    el('div', { class: 'stream-card mb' }, [
      bank('Channels', X32.strips('ch')),
      el('div', { class: 'mb-split' }, [bank('Aux', X32.strips('auxin')), bank('Buses', X32.strips('bus')), bank('Matrix', X32.strips('mtx')), bank('Main', [X32.STRIP_BY_ID.mono1, X32.STRIP_BY_ID.main1])]),
    ]),
  );
}

function RecorderCard() {
  const on = recStatus.on;
  const start = async () => {
    if (connState !== 'connected') return toast('Connect to the console first');
    const names = Object.fromEntries(X32.ALL_STRIPS.filter((s) => s.meter).map((s) => [s.id, nameOf(s)]));
    const st = await window.x32.recorder.start({ names, streamId: streamStrip()?.id || null });
    if (st.error) toast(st.error);
  };
  recListEl = el('div', { class: 'rec-list' });
  refreshRecordings();
  return el('div', { class: `stream-card rec-card${on ? ' on' : ''}` }, [
    el('div', { class: 'stream-head' }, [
      el('div', {}, [
        el('div', { class: 'sermon-title' }, [on ? el('span', { class: 'rec-dot' }) : null, el('span', { text: on ? 'Recording levels' : 'Level recorder' }), on ? el('span', { class: 'rec-clock', id: 'recClock' }) : null]),
        el('div', { class: 'hint', text: 'Writes down the level of every channel and bus once a second. No sound is recorded. It uses the meters the console already sends, so the console does no extra work.' }),
      ]),
      el('button', { class: on ? 'danger big-btn' : 'primary big-btn', text: on ? 'Stop' : 'Start recording', onclick: () => (on ? window.x32.recorder.stop() : start()) }),
    ]),
    on ? el('div', {}, [
      el('div', { class: 'hint', text: 'What is happening now? Click as the service moves on, to compare the parts later.' }),
      el('div', { class: 'rec-parts' }, REC_PARTS.map((p) => el('button', { class: `toggle${recStatus.part === p ? ' on' : ''}`, text: p, onclick: () => window.x32.recorder.mark(p) }))),
    ]) : null,
    recStatus.error ? el('div', { class: 'sv-note', text: recStatus.error }) : null,
    recListEl,
  ]);
}

const recTitle = (name) => {
  const m = /^service-(\d+)-(\d+)-(\d+)-(\d\d)(\d\d)/.exec(name);
  return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : name;
};

async function refreshRecordings() {
  const box = recListEl;
  const list = await window.x32.recorder.list();
  if (box !== recListEl) return;
  box.replaceChildren(
    el('div', { class: 'mg-select-row' }, [
      el('span', { class: 'hint', text: list.length ? 'Saved recordings' : 'No recordings yet.' }),
      el('button', { class: 'ghost', text: 'Open folder', title: 'The files open in Excel', onclick: () => window.x32.recorder.openFolder() }),
    ]),
    ...list.slice(0, 6).map((r) => el('button', { class: 'rec-item', onclick: () => openRecording(r.name) }, [el('span', { text: `${recTitle(r.name)}${r.current ? ' (recording now)' : ''}` }), el('span', { class: 'hint', text: 'View' })])),
  );
}

async function openRecording(name) {
  let d = null;
  try {
    d = await window.x32.recorder.read(name);
  } catch {
    /* moved or deleted */
  }
  if (!d) return toast('Could not open this recording');
  const canvas = el('canvas', { class: 'rec-graph' });
  const hover = el('div', { class: 'hint', text: 'Move the mouse over the graph to read a moment.' });
  const used = d.names.map((_, i) => i).filter((i) => i !== d.streamCol && d.parts.some((p) => p.cols[i].avg !== null));
  const cell = (c) => {
    if (c.avg === null) return el('td', { class: 'none', text: '—' });
    return el('td', { class: c.clips ? 'clip' : '', title: `Highest ${c.max.toFixed(0)} dBFS${c.clips ? `, clipped in ${c.clips} s` : ''}`, text: c.avg.toFixed(0) });
  };
  const row = (i, cls = '') => el('tr', { class: cls }, [el('th', { text: d.names[i].replace(' [stream]', ' (stream)') }), ...d.parts.map((p) => cell(p.cols[i]))]);
  const close = () => dlg.remove();
  const table = d.parts.length
    ? el('div', { class: 'rec-table' }, [el('table', {}, [
        el('tr', {}, [el('th', { text: 'Average level (dBFS)' }), ...d.parts.map((p) => el('th', {}, [el('div', { text: p.name || 'Not marked' }), el('div', { class: 'hint', text: `${p.clock} · ${fmtSpan(p.to - p.from)}` })]))]),
        row(d.streamCol, 'stream'), ...used.map((i) => row(i)),
      ])])
    : el('div', { class: 'empty-note', text: 'Nothing was recorded yet.' });
  const dlg = el('div', { class: 'modal-back', onclick: (e) => e.target === dlg && close() }, [
    el('div', { class: 'modal wide' }, [
      el('div', { class: 'modal-head' }, [el('strong', { text: recTitle(name) }), el('span', { class: 'hint', text: `${fmtSpan(d.seconds)} · ${(d.names[d.streamCol] || '').replace(' [stream]', '')} over time` })]),
      el('div', { class: 'modal-body' }, [canvas, hover, table, el('div', { class: 'hint', text: 'Averages count only the time a channel was in use. Red means it clipped.' })]),
      el('div', { class: 'modal-foot' }, [el('button', { class: 'ghost', text: 'Open folder', onclick: () => window.x32.recorder.openFolder() }), el('button', { class: 'primary', text: 'Close', onclick: close })]),
    ]),
  ]);
  document.body.append(dlg);

  const pts = d.points;
  if (!pts.length) return;
  const t0 = pts[0].t;
  const span = Math.max(1, pts.at(-1).t - t0);
  const { ctx, w, h } = prepCanvas(canvas) || {};
  const X = (t) => ((t - t0) / span) * w;
  const Y = (db) => 16 + (1 - Math.max(0, Math.min(1, (db + 60) / 60))) * (h - 20);
  ctx.font = '11px system-ui, sans-serif';
  d.parts.forEach((p, i) => {
    const to = d.parts[i + 1]?.from ?? p.to;
    ctx.fillStyle = i % 2 ? '#1c2026' : '#15181d';
    ctx.fillRect(X(p.from), 0, X(to) - X(p.from) + 1, h);
    if (X(to) - X(p.from) > 50) {
      ctx.fillStyle = '#9aa1ad';
      ctx.fillText(p.name, X(p.from) + 5, 12, X(to) - X(p.from) - 8);
    }
  });
  ctx.fillStyle = 'rgba(70,167,88,0.13)';
  ctx.fillRect(0, Y(-3), w, Y(-30) - Y(-3));
  ctx.lineWidth = 1.5;
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].t - pts[i - 1].t > d.step * 3) continue; // the console was away
    ctx.strokeStyle = { speech: '#4fd1c5', song: '#a78bfa' }[pts[i].heard] || '#9aa1ad';
    ctx.beginPath();
    ctx.moveTo(X(pts[i - 1].t), Y(pts[i - 1].db));
    ctx.lineTo(X(pts[i].t), Y(pts[i].db));
    ctx.stroke();
    if (pts[i].db >= -0.2) {
      ctx.fillStyle = '#e5484d';
      ctx.fillRect(X(pts[i].t) - 1, 14, 2, h);
    }
  }
  canvas.addEventListener('pointermove', (e) => {
    const t = t0 + (e.offsetX / canvas.clientWidth) * span;
    const p = pts.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
    const part = d.parts.find((q) => p.t >= q.from && p.t <= q.to);
    hover.textContent = `${fmtSpan(p.t)} in${part && part.name ? ` · ${part.name}` : ''} · ${p.db.toFixed(0)} dBFS${p.heard ? ` · ${p.heard === 'song' ? 'song' : 'speaking'}` : ''}`;
  });
}

function showRecStatus(st) {
  const was = recStatus;
  recStatus = st;
  $('recPill').hidden = !st.on;
  if (st.error && st.error !== was.error) toast(st.error);
  if (currentView === 'levels') renderLevels();
}

let recHeard = null;
function initRecorder() {
  window.x32.recorder.onStatus(showRecStatus);
  window.x32.recorder.status().then(showRecStatus);
  setInterval(() => {
    if (!recStatus.on) {
      recHeard = null; // tell the next recording from the start
      return;
    }
    const text = fmtSpan((Date.now() - recStatus.startedAt) / 1000);
    $('recPill').textContent = `● REC ${text}`;
    const clock = $('recClock');
    if (clock) clock.textContent = text;
    if (stream.kind !== recHeard) window.x32.recorder.heard((recHeard = stream.kind));
  }, 1000);
}
