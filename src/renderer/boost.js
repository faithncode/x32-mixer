/* global X32, LevelMath, state, el, sermon, sermonExpected, sermonSend, sermonOnPath, saveSermon, toStoredDb, fromStoredDb, srcStrip, nameOf, groupMuted, roleLabels, stream, streamStrip, powerMean, guard, outroActive, connState, connHost, known, load, dragging, setParam, readConsole, tracks, median, towards, confirmDialog, toast, currentView, SAMPLE_MS, SEND_TOL */
'use strict';
// ---------------------------------------------------------------------------
// Speech loudness: the gain knob stays where the room needs it, so quiet speech
// on the stream is brought up with the stream bus fader and the mics' sends to
// it. Measures while someone speaks, shows the sums, and moves only on a click.
// ---------------------------------------------------------------------------
const BOOST_GLIDE_DB_S = 3;
const BOOST_SAMPLES = 20; // 10 s of speech
const BOOST_MIN = 8;
let boostHist = []; // {loud, peak} while someone speaks and no song plays
let boostFader = null; // the fader position those were measured at
let boostRun = null; // {parts: [{path, id, from, to, at}], back}
let boostUndo = null; // {host, bus, parts}
let boostEls = null;

const boostGoal = () => sermon.speechGoal ?? -12;
const fmtGain = (db) => (db === -Infinity ? '−∞' : `${db > 0 ? '+' : db < 0 ? '−' : ''}${Math.abs(db).toFixed(0)} dB`);

function boostMics() {
  return sermon.channels.filter((id) => {
    const s = srcStrip(id);
    const p = sermonSend(id);
    return known(p) && state.get(p) > 0 && state.get(s.on) === 1 && !groupMuted(s) && state.get(sermonOnPath(id)) === 1 && !sermon.paused.includes(id);
  });
}

function boostNow() {
  const s = streamStrip();
  if (!s || !known(s.fader) || boostHist.length < BOOST_MIN) return null;
  const mics = boostMics();
  const fader = X32.faderToDb(state.get(s.fader));
  const sends = mics.map((id) => ({ id, db: X32.faderToDb(state.get(sermonSend(id))) }));
  const loud = powerMean(boostHist.map((x) => x.loud));
  const peak = Math.max(...boostHist.map((x) => x.peak));
  return { s, fader, sends, loud, peak, plan: LevelMath.boostPlan({ loud, peak, goal: boostGoal(), fader, sends }) };
}

function boostBlocked() {
  if (connState !== 'connected') return 'Connect to the console first.';
  if (outroActive()) return 'The stream is on playback (End of service). Click Back to live first.';
  if (guard.offset < 0) return '“Step back when too loud” is holding the stream down right now, so it is already loud.';
  return null;
}

// Read the faders from the console first: the app's own copy can be a moment old.
async function boostStart() {
  const why = boostBlocked();
  if (why) return toast(why);
  const bus = sermon.bus;
  await readConsole([streamStrip().fader, ...boostMics().map(sermonSend)]);
  if (bus !== sermon.bus || boostRun) return;
  boostTick(); // starts measuring again if the fader was not where we thought
  const n = boostNow();
  if (!n) return toast('The stream fader had moved. Measuring again, try in a few seconds.');
  if (!n.plan.need) return;
  const parts = [];
  if (n.plan.faderAdd >= 0.05) parts.push({ path: n.s.fader, from: n.fader, to: n.fader + n.plan.faderAdd });
  for (const { id, db } of n.sends) if (n.plan.sendAdds[id] >= 0.05) parts.push({ path: sermonSend(id), id, from: db, to: db + n.plan.sendAdds[id] });
  if (!parts.length) return;
  confirmDialog('Raise the speaking level on the stream?', `${boostWords(n)} It moves slowly, and stops by itself if the stream gets close to clipping. The room and the gain knob don’t change.`, 'Raise it', () => {
    const again = boostBlocked();
    if (again) return toast(again);
    boostUndo = null;
    boostRun = { bus: sermon.bus, host: connHost, back: false, parts: parts.map((p) => ({ ...p, at: p.from })) };
  });
}

function boostBack() {
  if (!boostUndo || boostUndo.host !== connHost || boostUndo.bus !== sermon.bus) return;
  boostRun = { bus: boostUndo.bus, host: connHost, back: true, parts: boostUndo.parts.map((p) => ({ path: p.path, id: p.id, from: p.at, to: p.from, at: p.at })) };
  boostUndo = null;
}

const boostLeveled = (id) => id && sermon.on && id in sermon.base;

function boostTick() {
  const s = streamStrip();
  if (!s || connState !== 'connected') {
    boostHist = [];
    return;
  }
  if (boostRun) return boostStep();
  if (!known(s.fader)) return void load([s.fader]);
  const f = state.get(s.fader);
  if (boostFader === null || Math.abs(f - boostFader) > 0.001) {
    boostHist = []; // measured at another level: start again
    boostFader = f;
  }
  // A reader kept low on purpose is no reason to raise the whole stream.
  const heard = [...sermonLive].filter(([, l]) => l.status === 'leveling').map(([id]) => id);
  const lowOnPurpose = sermon.on && heard.length > 0 && heard.every((id) => voiceBelow(id) > 0);
  if (stream.kind === 'speech' && stream.loud > -60 && !lowOnPurpose) {
    boostHist.push({ loud: stream.loud, peak: stream.peak });
    if (boostHist.length > BOOST_SAMPLES) boostHist.shift();
  }
}

function boostStep() {
  const run = boostRun;
  const finish = (text) => {
    boostRun = null;
    boostHist = [];
    boostFader = null;
    if (!run.back && run.parts.some((p) => Math.abs(p.at - p.from) > 0.05)) boostUndo = { host: run.host, bus: run.bus, parts: run.parts };
    toast(text);
  };
  if (run.host !== connHost || run.bus !== sermon.bus || outroActive()) return finish('Stopped raising the stream');
  if (!run.back && stream.peak >= LevelMath.PEAK_CEILING_DB) return finish('Stopped early: the stream is loud enough now');
  let busy = false;
  for (const p of run.parts) {
    if (p.done) continue;
    const leveled = boostLeveled(p.id);
    // The operator's own hand wins. (A leveled send also moves by itself.)
    if (dragging.has(p.path) || (!leveled && Math.abs(X32.dbToFader(p.at) - state.get(p.path)) > SEND_TOL)) {
      p.done = p.byHand = true;
      continue;
    }
    const next = towards(p.at, p.to, BOOST_GLIDE_DB_S * (SAMPLE_MS / 1000));
    if (leveled) {
      // Voice leveling adds its own correction on top of the operator's level.
      sermon.base[p.id] = toStoredDb(Math.min(LevelMath.MAX_DB, fromStoredDb(sermon.base[p.id]) + next - p.at));
      setParam(p.path, sermonExpected(p.id));
      saveSermon();
    } else setParam(p.path, X32.dbToFader(next));
    p.at = next;
    if (next === p.to) p.done = true;
    else busy = true;
  }
  if (!busy) finish(run.parts.some((p) => p.byHand) ? 'Someone moved a fader by hand, so it was left there' : run.back ? 'Back to the earlier levels' : 'Done. Listen to the stream; Undo puts it back.');
}

function boostWords({ fader, sends, plan }) {
  const labels = roleLabels();
  const out = [];
  if (plan.faderAdd >= 0.5) out.push(`stream fader from ${fmtGain(fader)} to ${fmtGain(fader + plan.faderAdd)}`);
  const raised = sends.filter((x) => plan.sendAdds[x.id] >= 0.5);
  if (raised.length) out.push(`${raised.map((x) => `${labels[x.id]} from ${fmtGain(x.db)} to ${fmtGain(x.db + plan.sendAdds[x.id])}`).join(', ')} in the stream mix`);
  const text = out.join(', then ');
  return text ? `${text[0].toUpperCase()}${text.slice(1)}.` : '';
}

function BoostCard() {
  const box = (title) => {
    const v = el('strong');
    const n = el('span', { class: 'hint' });
    return { v, n, el: el('div', { class: 'boost-box' }, [el('span', { class: 'hint', text: title }), v, n]) };
  };
  const e = (boostEls = { mic: box('Mic level'), knob: box('Gain knob'), send: box('Send to stream'), fader: box('Stream fader'), now: box('Stream now'), goal: box('Aim for') });
  e.knob.v.textContent = 'Not touched';
  e.knob.n.textContent = 'set for the room';
  e.words = el('div', { class: 'boost-words' });
  e.go = el('button', { class: 'primary', text: 'Raise it', onclick: boostStart });
  e.back = el('button', { class: 'ghost', text: 'Undo', onclick: boostBack });
  const slider = el('input', { type: 'range', min: -20, max: -6, step: 1, value: boostGoal(), 'aria-label': 'Aim for' });
  slider.addEventListener('input', () => {
    sermon.speechGoal = Number(slider.value);
    saveSermon();
    refreshBoost();
  });
  e.goal.n.replaceWith(slider);
  const arrow = (t) => el('span', { class: 'boost-arrow', text: t });
  const card = el('div', { class: 'stream-card' }, [
    el('div', {}, [el('div', { class: 'sermon-title', text: 'Is speaking loud enough on the stream?' }), el('div', { class: 'hint', text: 'The gain knob stays where the room needs it. What is missing is added with the stream fader first, then the mics’ sends to the stream. Both can go up to +10.' })]),
    el('div', { class: 'boost-chain' }, [e.mic.el, e.knob.el, arrow('+'), e.send.el, arrow('+'), e.fader.el, arrow('='), e.now.el, arrow('→'), e.goal.el]),
    el('div', { class: 'boost-foot' }, [e.words, e.back, e.go]),
  ]);
  refreshBoost();
  return card;
}

function refreshBoost() {
  const e = boostEls;
  if (!e) return;
  const s = streamStrip();
  const n = boostNow();
  const fader = s && known(s.fader) ? X32.faderToDb(state.get(s.fader)) : null;
  const room = (db) => (db >= 9.95 ? 'at the top' : `${(LevelMath.MAX_DB - db).toFixed(0)} dB left`);
  const heard = boostMics().map((id) => ({ id, level: median((tracks.get(id)?.hist || []).slice(-6)), db: X32.faderToDb(state.get(sermonSend(id))) })).filter((x) => x.level > -45).sort((a, b) => b.level - a.level)[0];
  e.mic.v.textContent = heard ? fmtGain(heard.level) : '—';
  e.mic.n.textContent = heard ? roleLabels()[heard.id] : 'nobody speaking';
  e.send.v.textContent = heard ? fmtGain(heard.db) : '—';
  e.send.n.textContent = heard ? room(heard.db) : '';
  e.fader.v.textContent = fader === null ? '—' : fmtGain(fader);
  e.fader.n.textContent = fader === null || fader === -Infinity ? '' : room(fader);
  e.now.v.textContent = n ? fmtGain(n.loud) : '—';
  e.now.n.textContent = n ? `highest ${fmtGain(n.peak)}` : 'measuring';
  e.goal.v.textContent = fmtGain(boostGoal());
  e.back.hidden = !(boostUndo && boostUndo.host === connHost && boostUndo.bus === sermon.bus);
  e.go.hidden = Boolean(boostRun);
  e.go.disabled = true;
  const blocked = boostBlocked();
  let text;
  if (boostRun) text = boostRun.back ? 'Going back slowly…' : 'Raising slowly…';
  else if (blocked) text = blocked;
  else if (fader === -Infinity) text = 'The stream fader is all the way down. Bring it up first.';
  else if (!n) text = `Listening. It needs ${BOOST_MIN / 2} seconds of someone speaking with no song.`;
  else if (!n.plan.need) text = n.plan.limit === 'peak' ? 'Average is low, but the loudest moments are already near the top. Turn on “Keep voices even” or “Catch sudden shouts” first, then it can go up.' : 'Loud enough. Nothing to do.';
  else {
    text = `Needs ${n.plan.need.toFixed(0)} dB more. ${boostWords(n)}`;
    if (n.plan.limit === 'top') text += ` That reaches ${fmtGain(n.plan.reach)}: everything is then at +10, so the rest can only come from the mic (closer to the mouth) or the gain knob.`;
    if (n.plan.limit === 'peak') text += ' It stops there so the loudest moments don’t clip.';
    e.go.disabled = !(n.plan.faderAdd >= 0.05 || Object.values(n.plan.sendAdds).some((a) => a >= 0.05));
  }
  e.words.textContent = text;
}

setInterval(boostTick, 500); // same pace as SAMPLE_MS, which app.js defines after this file loads
