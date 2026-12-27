/* global X32, state, store, el, $, connState, connHost, known, sermon, sermonLive, sermonStatus, sermonResumeAsk:writable, saveSermon, setSermonOn, setSermonMode, openSermonSetup, renderSermonPill, sameConsole, srcStrip, nameOf, roleLabels, tracks, bandNow, stream, streamStrip, powerMean, guard, setGuardOn, openLimiterDialog, undoLimiter, BoostCard, refreshBoost, OutroCard, refreshOutroCard, outroActive, currentView, toast, prepCanvas, SERMON_SPEEDS, FADER_MAX_DB, GUARD_CEILING_DB, GUARD_MAX_DB */
'use strict';
// ---------------------------------------------------------------------------
// Live stream screen. Answers three questions, top to bottom: how does the
// stream sound now, what is the app doing about it, and who is being adjusted.
// Everything here only shows or switches things on; the work is in app.js.
// ---------------------------------------------------------------------------
// Too quiet is judged against the level the operator aims for, so this screen
// never says "good" while the loudness card below asks for a lot more.
const quietDb = () => Math.max(-30, Math.min(-16, boostGoal() - 8));
const LIVE_LOUD_DB = -3; // peaks above this are close to clipping
const LIVE_HISTORY = 600; // seconds shown in the graph
const JUMP_DB = 6; // a change this big between speech and songs is noticeable
const liveHistory = []; // {db, kind, clip} once per second

const livePos = (db) => Math.max(0, Math.min(1, (db + 60) / 60));
const fmtDbfs = (d) => (d > -90 ? `${d.toFixed(0)} dBFS` : '—');

let livePair = [];
setInterval(() => {
  if (connState !== 'connected' || !streamStrip()) return;
  livePair.push(stream.peak);
  if (livePair.length < 2) return;
  liveHistory.push({ db: Math.max(...livePair), kind: stream.kind, clip: livePair.some((d) => d >= -0.2) });
  if (liveHistory.length > LIVE_HISTORY) liveHistory.shift();
  livePair = [];
}, 500);

// The last 10 s without the pauses, so a breath between sentences isn't "too quiet".
const liveRecent = () => (tracks.get(streamStrip()?.id)?.hist || []).slice(-20);
const liveAverage = () => powerMean(liveRecent().filter((d) => d > -60));

// The one-word answer. It changes only after two seconds, so it doesn't flicker.
const verdict = { key: '', pending: '', since: 0 };
function liveVerdict() {
  let key;
  if (connState !== 'connected') key = 'offline';
  else if (outroActive()) key = 'playback';
  else if (stream.peak >= GUARD_CEILING_DB || (stream.clips.length && Date.now() - stream.clips.at(-1) < 5000)) key = 'loud';
  else if (!(stream.loud > -60)) key = 'silent';
  else if (liveAverage() < quietDb()) key = 'quiet';
  else key = 'good';
  const now = Date.now();
  if (key !== verdict.pending) Object.assign(verdict, { pending: key, since: now });
  if (!verdict.key || key === 'offline' || key === 'loud' || now - verdict.since >= 2000) verdict.key = key;
  return verdict.key;
}
const VERDICTS = {
  offline: ['Not connected', 'Connect to the console to see the stream.'],
  playback: ['Playback only', 'The closing music is on the stream. The microphones are held off.'],
  loud: ['Too loud', 'The stream is hitting the top and may crackle for viewers.'],
  silent: ['Silent', 'Nothing is reaching the stream right now.'],
  quiet: ['Too quiet', 'Viewers may have to turn their volume up.'],
  good: ['Sounds good', 'The level is comfortable for viewers.'],
};

let liveEls = null;
const voiceEls = new Map();

function renderSermonView() {
  const view = $('sermonView');
  voiceEls.clear();
  const s = streamStrip();
  const resume = sermonResumeAsk
    ? el('div', { class: 'resume-banner' }, [
        el('div', { text: 'Voice leveling was on when the app closed. Carry on, or turn it off and put your stream levels back?' }),
        el('button', { class: 'primary', text: 'Carry on', onclick: () => { sermonResumeAsk = false; renderSermonPill(); renderSermonView(); } }),
        el('button', { class: 'ghost', text: 'Turn off & restore', onclick: () => setSermonOn(false) }),
      ])
    : null;
  if (!s) {
    liveEls = null;
    view.replaceChildren(LiveSetupSteps(), OutroCard());
    return refreshSermonView();
  }
  liveEls = {};
  const parts = [resume];
  if (outroActive()) parts.push(OutroCard());
  parts.push(LiveNowCard(s));
  if (!sermon.channels.length || !sermon.music.length) parts.push(LiveSetupSteps());
  parts.push(LiveHelpers(s));
  if (sermon.channels.length) parts.push(BoostCard(), LiveVoices());
  if (!outroActive()) parts.push(OutroCard());
  parts.push(LiveFineTune());
  view.replaceChildren(...parts.filter(Boolean));
  refreshSermonView();
}

function LiveSetupSteps() {
  const step = (n, done, title, why) =>
    el('div', { class: `live-step${done ? ' done' : ''}` }, [el('span', { class: 'live-step-num', text: done ? '✓' : String(n) }), el('div', {}, [el('div', { class: 'switch-label', text: title }), el('div', { class: 'hint', text: why })])]);
  return el('div', { class: 'stream-card' }, [
    el('div', { class: 'stream-head' }, [
      el('div', {}, [el('div', { class: 'sermon-title', text: 'Set up once' }), el('div', { class: 'hint', text: 'Saved on this computer. Only the live stream is ever changed, never the room.' })]),
      el('button', { class: 'primary', text: 'Set up…', onclick: () => openSermonSetup(false) }),
    ]),
    el('div', { class: 'live-steps' }, [
      step(1, Boolean(sermon.bus), 'Choose the live stream bus', 'The mix that goes to YouTube, Facebook or the recording.'),
      step(2, sermon.channels.length > 0, 'Choose the speaking mics', 'Pastor, translator, Bible readers.'),
      step(3, sermon.music.length > 0, 'Choose the band', 'So the app can tell a song from speaking.'),
    ]),
  ]);
}

function LiveNowCard(s) {
  const e = liveEls;
  e.word = el('div', { class: 'live-word' });
  e.why = el('div', { class: 'live-why' });
  e.fill = el('div', { class: 'live-fill' });
  e.peak = el('div', { class: 'live-peak' });
  e.nums = el('div', { class: 'live-nums' });
  e.jump = el('div', { class: 'live-jump' });
  e.canvas = el('canvas', { class: 'live-graph' });
  const zone = (cls, from, to, text) => el('div', { class: `live-zone ${cls}`, style: `left:${livePos(from) * 100}%;width:${(livePos(to) - livePos(from)) * 100}%` }, [el('span', { text })]);
  e.zoneQuiet = zone('quiet', -60, quietDb(), 'Too quiet');
  e.zoneGood = zone('good', quietDb(), LIVE_LOUD_DB, 'Good');
  return e.card = el('div', { class: 'stream-card live-now' }, [
    el('div', { class: 'stream-head' }, [
      el('div', { class: 'live-verdict' }, [e.word, e.why]),
      el('div', { class: 'live-bus' }, [el('span', { class: 'hint', text: 'Live stream' }), el('strong', { text: nameOf(s) })]),
      el('button', { class: 'ghost', text: 'Setup…', onclick: () => openSermonSetup(false) }),
    ]),
    el('div', { class: 'live-meter' }, [e.zoneQuiet, e.zoneGood, zone('loud', LIVE_LOUD_DB, 0, ''), e.fill, e.peak]),
    e.nums,
    e.canvas,
    el('div', { class: 'live-legend' }, [
      el('span', { class: 'key speech', text: 'Speaking' }), el('span', { class: 'key song', text: 'Song' }), el('span', { class: 'key clip', text: 'Too loud' }),
      el('span', { class: 'hint', text: 'Stream level over the last 10 minutes. A steady line means no sudden jumps for viewers.' }),
    ]),
    e.jump,
  ]);
}

const bigSwitch = (on, title, onclick) => el('button', { class: `switch big${on ? ' on' : ''}`, role: 'switch', 'aria-checked': String(on), 'aria-label': title, title, onclick }, [el('span', { class: 'knobdot' })]);

function LiveHelpers(s) {
  const e = liveEls;
  const lim = sermon.limiter && sermon.limiter.bus === sermon.bus ? sermon.limiter : null;
  const helper = (key, on, title, what, toggle) => {
    e[key] = el('div', { class: 'live-doing' });
    return el('div', { class: `live-helper${on ? ' on' : ''}` }, [
      el('div', { class: 'live-helper-head' }, [el('div', { class: 'sermon-title', text: title }), bigSwitch(on, title, toggle)]),
      el('div', { class: 'live-what', text: what }),
      e[key],
    ]);
  };
  return el('div', {}, [
    el('div', { class: 'live-heading', text: 'Let the app help' }),
    el('div', { class: 'live-helpers' }, [
      helper('voices', sermon.on, 'Keep voices even', 'Slowly turns a quiet speaker up and a loud speaker down, so nobody jumps out. Pauses during songs. (Sermon mode)', () => setSermonOn(!sermon.on)),
      helper('guard', guard.on, 'Step back when too loud', `If the stream gets close to clipping, lowers it a little at a time (at most ${GUARD_MAX_DB} dB), then eases it back. (Clip guard)`, () => setGuardOn(!guard.on)),
      helper('limiter', Boolean(lim), 'Catch sudden shouts', `Uses the console’s own compressor on ${nameOf(s)} to stop short bursts. Works even if this computer is off. (Limiter)`, () => (lim ? undoLimiter() : openLimiterDialog())),
    ]),
  ]);
}

function LiveVoices() {
  const modes = [
    ['auto', 'Detect', 'The app listens to the band and decides'],
    ['speech', 'Speaking', 'Always keep voices even'],
    ['song', 'Song', 'Leave the voices at your own levels'],
  ];
  const labels = roleLabels();
  liveEls.mode = el('span', { class: 'live-mode-now' });
  const rows = sermon.channels.map((id) => {
    const s = srcStrip(id);
    const r = { say: el('div', { class: 'live-say' }), bar: el('div', { class: 'sv-level-bar' }), target: el('div', { class: 'sv-target', title: 'The level the app aims for' }), adj: el('div', { class: 'live-adj' }), note: el('div', { class: 'sv-note' }) };
    const pause = el('button', { class: `toggle${sermon.paused.includes(id) ? ' on' : ''}`, text: 'Leave alone', title: 'Stop adjusting this person only' });
    pause.addEventListener('click', () => {
      sermon.paused = sermon.paused.includes(id) ? sermon.paused.filter((x) => x !== id) : [...sermon.paused, id];
      pause.classList.toggle('on', sermon.paused.includes(id));
      saveSermon();
    });
    r.row = el('div', { class: 'live-voice' }, [
      el('div', { class: 'live-who' }, [el('div', { class: 'sv-role', text: labels[id] }), el('div', { class: 'hint', text: nameOf(s) === s.defaultName ? 'Speaking mic' : s.defaultName })]),
      el('div', { class: 'live-mid' }, [el('div', { class: 'sv-level' }, [r.bar, r.target]), r.say, r.note]),
      r.adj,
      pause,
    ]);
    voiceEls.set(id, r);
    return r.row;
  });
  return el('div', { class: 'stream-card' }, [
    el('div', { class: 'stream-head' }, [
      el('div', {}, [el('div', { class: 'sermon-title', text: 'Voices' }), liveEls.mode]),
      el('div', { class: 'segmented' }, modes.map(([m, label, title]) => el('button', { class: sermon.mode === m ? 'active' : '', text: label, title, onclick: () => setSermonMode(m) }))),
    ]),
    el('div', { class: 'live-voices' }, rows),
    ReaderLevel(),
  ]);
}

function ReaderLevel() {
  if (!sermon.channels.some(isReader)) return el('div', { class: 'hint', text: 'To keep a Bible reader below the others, choose “Bible reader” for that mic in Setup.' });
  const say = () => (sermon.readerBelow ? `${sermon.readerBelow} dB lower` : 'Same as others');
  const input = el('input', { type: 'range', min: 0, max: 12, step: 1, value: sermon.readerBelow, 'aria-label': 'Bible reader level' });
  const out = el('output', { text: say() });
  input.addEventListener('input', () => {
    sermon.readerBelow = Number(input.value);
    out.textContent = say();
    saveSermon();
  });
  return el('div', { class: 'reader-level' }, [
    el('label', { class: 'slider' }, [el('span', { class: 'slider-label', text: 'Bible reader' }), input, out]),
    el('div', { class: 'hint', text: 'How far below the pastor and translator “Keep voices even” aims. It moves there slowly while the reader speaks.' }),
  ]);
}

function LiveFineTune() {
  const range = (label, key, min, max, fmt, why) => {
    const input = el('input', { type: 'range', min, max, step: 1, value: sermon[key] });
    const out = el('output', { text: fmt(sermon[key]) });
    input.addEventListener('input', () => {
      sermon[key] = Number(input.value);
      out.textContent = fmt(sermon[key]);
      saveSermon();
    });
    return el('label', { class: 'slider', title: why }, [el('span', { class: 'slider-label', text: label }), input, out]);
  };
  const speed = el('select', {}, Object.keys(SERMON_SPEEDS).map((k) => el('option', { value: k, text: `${k[0].toUpperCase()}${k.slice(1)} (${SERMON_SPEEDS[k]} dB a second)` })));
  speed.value = sermon.speed;
  speed.addEventListener('change', () => {
    sermon.speed = speed.value;
    saveSermon();
  });
  const learn = el('button', {
    class: 'ghost',
    text: 'Use the level of whoever is speaking now',
    onclick: () => {
      const levels = [...sermonLive].filter(([, l]) => typeof l.level === 'number').map(([id, l]) => l.level + voiceBelow(id));
      if (!levels.length) return toast('Nobody is speaking right now');
      sermon.target = Math.round(levels.reduce((a, b) => a + b, 0) / levels.length);
      saveSermon();
      renderSermonView();
    },
  });
  const box = el('details', { class: 'stream-card live-tune' }, [
    el('summary', { text: 'Fine-tune' }),
    el('div', { class: 'sermon-settings' }, [
      range('Aim for', 'target', -35, -6, (v) => `${v} dBFS`, 'How loud every voice should be'),
      learn,
      range('Turn up at most', 'maxBoost', 0, 12, (v) => `+${v} dB`),
      range('Turn down at most', 'maxCut', 0, 12, (v) => `-${v} dB`),
      el('label', { class: 'select' }, [el('span', { class: 'slider-label', text: 'How fast' }), speed]),
      BandGroupMeter(),
    ]),
  ]);
  box.open = store.getItem('liveTuneOpen') === 'true';
  box.addEventListener('toggle', () => store.setItem('liveTuneOpen', String(box.open)));
  return box;
}

// Band group meter: the band's combined level against the song line.
let bandEls = null;
function BandGroupMeter() {
  if (!sermon.music.length) {
    bandEls = null;
    return el('div', { class: 'hint', text: 'Choose the band in Setup so the app can tell songs from speaking.' });
  }
  const bar = el('div', { class: 'band-bar' });
  const line = el('div', { class: 'band-line' });
  const readout = el('div', { class: 'hint' });
  const slider = el('input', { type: 'range', min: -50, max: 0, step: 1, value: sermon.bandDb, class: 'band-slider' });
  const out = el('output', { text: `${sermon.bandDb} dBFS` });
  slider.addEventListener('input', () => {
    sermon.bandDb = Number(slider.value);
    out.textContent = `${sermon.bandDb} dBFS`;
    saveSermon();
    refreshBandMeter();
  });
  bandEls = { bar, line, readout };
  return el('div', { class: 'band-meter-box' }, [
    el('div', { class: 'switch-label', text: 'When is it a song?' }),
    el('div', { class: 'hint', text: 'When the band together is louder than the line. Watch the bar during a song and during speaking, then put the line between the two.' }),
    el('div', { class: 'band-meter' }, [bar, line]),
    el('label', { class: 'slider' }, [el('span', { class: 'slider-label', text: 'Song line' }), slider, out]),
    readout,
  ]);
}
function refreshBandMeter() {
  if (!bandEls) return;
  const live = connState === 'connected';
  const lvl = live ? bandNow.level : -Infinity;
  bandEls.bar.style.width = `${livePos(lvl) * 100}%`;
  bandEls.bar.classList.toggle('song', live && bandNow.song);
  bandEls.line.style.left = `${livePos(sermon.bandDb) * 100}%`;
  bandEls.readout.textContent = !live ? 'Not connected' : `The band is ${lvl > -90 ? `at ${lvl.toFixed(0)} dBFS` : 'silent'} (${bandNow.playing.length} of ${bandNow.total} playing), so this is ${bandNow.song ? 'a song' : 'not a song'}.`;
}

function voicesDoing() {
  if (!sermon.on) return sermon.pendingRestore ? 'Off. Your levels are sliding back.' : sermon.channels.length ? 'Off' : 'Choose the speaking mics first.';
  if (sermonResumeAsk) return 'Waiting for your answer at the top.';
  if (connState !== 'connected') return 'Waiting for the console.';
  if (!sameConsole()) return 'This is a different console, so nothing is changed.';
  if (sermonStatus.song) return 'Song: voices are at your own levels.';
  const busy = sermon.channels.filter((id) => Math.abs(sermon.corr[id] || 0) >= 0.5);
  const labels = roleLabels();
  const stuck = sermon.channels.filter(voiceAtTop);
  if (stuck.length) return `${stuck.map((id) => labels[id]).join(', ')} can’t go any higher. Use “Raise it” below.`;
  if (!busy.length) return sermonStatus.speakers ? 'On. Everyone is even, nothing to change.' : 'On. Waiting for someone to speak.';
  return busy.map((id) => `${labels[id]} ${sermon.corr[id] > 0 ? 'up' : 'down'} ${Math.abs(sermon.corr[id]).toFixed(0)} dB`).join(', ');
}

function guardDoing() {
  if (!guard.on) return guard.pendingRestore ? 'Off. The stream fader is sliding back to your level.' : 'Off';
  if (connState !== 'connected') return 'Waiting for the console.';
  if (guard.host !== connHost) return 'This is a different console, so nothing is changed.';
  if (!(guard.offset < 0)) return 'On. Not needed right now.';
  return `Stream turned down ${(-guard.offset).toFixed(1)} dB.${guard.offset <= -GUARD_MAX_DB ? ' That is the most it will do: lower the mix or switch on “Catch sudden shouts”.' : ''}`;
}

// Speaking, still too quiet, and already up as far as it may go.
function voiceAtTop(id) {
  const live = sermonLive.get(id);
  if (!live || live.status !== 'leveling' || live.level === null) return false;
  const corr = sermon.corr[id] || 0;
  return live.level + corr - live.aim < -2 && corr >= Math.min(sermon.maxBoost, live.room ?? Infinity) - 0.2;
}

function voiceSays(id) {
  const live = sermonLive.get(id) || { level: null, status: 'holding' };
  const corr = sermon.corr[id] || 0;
  if (!sermon.on || sermonResumeAsk) return 'Not adjusted';
  if (live.status === 'paused') return 'Left alone, as you asked';
  if (live.status === 'manual') return 'You are moving it';
  if (live.status === 'off') return 'Muted, or not sent to the stream';
  if (live.status === 'send at -∞') return 'Its stream level is all the way down';
  if (live.status === 'waiting') return 'Reading from the console…';
  if (live.status === 'song') return 'Song: at your own level';
  if (live.level === null || live.status !== 'leveling') return Math.abs(corr) >= 0.5 ? 'Not speaking. Ready for next time.' : 'Not speaking';
  const off = live.level + corr - live.aim;
  if (off < -2) return voiceAtTop(id) ? 'Speaking quietly: already up as far as allowed' : 'Speaking quietly: turning up';
  if (off > 2) return corr <= 0.2 - voiceMaxCut(id) ? 'Speaking loudly: already down as far as allowed' : 'Speaking loudly: turning down';
  return 'Speaking: just right';
}

function refreshSermonView() {
  if (currentView !== 'sermon') return;
  refreshOutroCard();
  refreshBandMeter();
  refreshBoost();
  const e = liveEls;
  if (!e) return;
  const live = connState === 'connected';
  const key = liveVerdict();
  e.card.dataset.verdict = key;
  e.word.textContent = VERDICTS[key][0];
  e.why.textContent = key === 'loud' && guard.on ? 'The stream is hitting the top. The app is turning it down.' : VERDICTS[key][1];
  e.fill.style.width = `${(live ? livePos(stream.loud) : 0) * 100}%`;
  const quiet = livePos(quietDb()) * 100;
  e.zoneQuiet.style.width = e.zoneGood.style.left = `${quiet}%`;
  e.zoneGood.style.width = `${livePos(LIVE_LOUD_DB) * 100 - quiet}%`;
  const highest = Math.max(-Infinity, ...liveRecent());
  e.peak.style.left = `${livePos(highest) * 100}%`;
  e.peak.style.opacity = live && highest > -60 ? 1 : 0;
  const clips = stream.clips.length;
  e.nums.textContent = live ? `Level ${fmtDbfs(stream.loud)} · highest in the last 10 s ${fmtDbfs(highest)} · ${clips ? `clipped ${clips} time${clips === 1 ? '' : 's'}` : 'no clipping'} in the last 10 minutes` : '';
  drawLiveGraph(e.canvas);

  // Speech against songs: the jump viewers complain about.
  const sp = powerMean(stream.speech);
  const so = powerMean(stream.song);
  let text = '';
  let warn = false;
  if (stream.speech.length >= 20 && stream.song.length >= 20) {
    const d = sp - so;
    warn = Math.abs(d) > JUMP_DB;
    if (d < -JUMP_DB) text = `Speaking is ${(-d).toFixed(0)} dB quieter than the songs, so viewers hear a jump. ${sermon.on ? 'Raise “Aim for” in Fine-tune.' : 'Turn on “Keep voices even”.'}`;
    else if (d > JUMP_DB) text = `Songs are ${d.toFixed(0)} dB quieter than speaking, so viewers hear a jump. Raise the band in the stream mix.`;
    else text = 'Speaking and songs are at a similar level. No jump for viewers.';
  } else if (sermon.channels.length && sermon.music.length) text = 'Still listening to compare speaking with songs. This needs about 10 seconds of each.';
  e.jump.hidden = !text;
  e.jump.textContent = text;
  e.jump.classList.toggle('warn', warn);
  e.jump.classList.toggle('wait', text.startsWith('Still'));

  e.voices.textContent = voicesDoing();
  e.guard.textContent = guardDoing();
  const lim = sermon.limiter && sermon.limiter.bus === sermon.bus;
  e.limiter.textContent = lim ? 'On, working inside the console.' : 'Off';
  if (e.mode) {
    const n = sermonStatus.speakers;
    e.mode.textContent = !live ? '' : stream.kind === 'song' ? 'Now: song' : n > 1 && sermon.on ? `Now: ${n} people speaking, each kept a little lower` : stream.kind === 'speech' ? 'Now: speaking' : 'Now: nobody is speaking';
  }
  for (const [id, r] of voiceEls) {
    const t = tracks.get(id);
    r.bar.style.width = `${livePos(live && t.hist.length ? t.hist.at(-1) : -Infinity) * 100}%`;
    r.target.style.left = `${livePos(voiceTarget(id)) * 100}%`;
    r.say.textContent = voiceSays(id);
    const corr = sermon.corr[id] || 0;
    r.adj.textContent = Math.abs(corr) < 0.1 ? '0 dB' : `${corr > 0 ? '▲ +' : '▼ '}${corr.toFixed(1)} dB`;
    r.adj.className = `live-adj${corr >= 0.1 ? ' up' : corr <= -0.1 ? ' down' : ''}`;
    const st = sermonLive.get(id);
    const tight = sermon.on && st && typeof st.room === 'number' && st.room < sermon.maxBoost;
    r.note.hidden = !tight;
    if (tight) r.note.textContent = `Can only go up ${Math.max(0, st.room).toFixed(0)} dB more: this mic’s stream level is near the top (+${FADER_MAX_DB}). “Is speaking loud enough” above can use the stream fader instead.`;
  }
}

function drawLiveGraph(canvas) {
  const { ctx, w, h } = prepCanvas(canvas) || {};
  if (!w) return;
  ctx.clearRect(0, 0, w, h);
  const y = (db) => h - livePos(db) * h;
  ctx.fillStyle = 'rgba(70,167,88,0.13)';
  ctx.fillRect(0, y(LIVE_LOUD_DB), w, y(quietDb()) - y(LIVE_LOUD_DB));
  const dx = w / LIVE_HISTORY;
  const x0 = w - liveHistory.length * dx;
  const colors = { speech: '#4fd1c5', song: '#a78bfa' };
  ctx.lineWidth = 1.6;
  for (let i = 0; i < liveHistory.length; i++) {
    const p = liveHistory[i];
    const x = x0 + i * dx;
    if (i) {
      ctx.strokeStyle = colors[p.kind] || '#7d838e';
      ctx.beginPath();
      ctx.moveTo(x - dx, y(liveHistory[i - 1].db));
      ctx.lineTo(x, y(p.db));
      ctx.stroke();
    }
    if (p.clip) {
      ctx.fillStyle = '#e5484d';
      ctx.fillRect(x - 1, 0, 2, h);
    }
  }
}
