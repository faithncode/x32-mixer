'use strict';
// Level recorder: one line per second with the highest level of every channel
// and bus, written to a CSV file. Off unless the operator starts it.
//
// It only listens to the meters the console already sends for the screen, so it
// adds no traffic to the console. Lines are kept in memory and appended every
// few seconds in the background.
const fs = require('node:fs');
const path = require('node:path');
const X32 = require('../shared/x32');

const FLOOR_DB = -90;
const CLIP_DB = -0.2;
const ACTIVE_DB = -50;
const FLUSH_ROWS = 5;
const MAX_HOURS = 8; // a forgotten recording stops by itself
const STRIPS = X32.ALL_STRIPS.filter((s) => s.meter);
const FIXED = ['Time', 'Seconds', 'Part', 'Heard'];

const pad = (n) => String(n).padStart(2, '0');
const clock = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const toDb = (lin) => (lin > 0 ? Math.max(FLOOR_DB, 20 * Math.log10(lin)) : FLOOR_DB);
const csv = (v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

function parseLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

function createRecorder({ dir, onStatus = () => {}, now = () => new Date(), tickMs = 1000 }) {
  let run = null;

  const status = () => (run ? { on: true, file: path.basename(run.file), startedAt: run.startedAt, part: run.part, rows: run.rows, error: null } : { on: false, error: lastError });
  let lastError = null;

  function start({ names = {}, streamId = null } = {}) {
    if (run) return status();
    lastError = null;
    const d = now();
    const base = `service-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    const file = path.join(dir, `${base}.csv`);
    const cols = STRIPS.map((s) => {
      const n = String(names[s.id] || '').trim();
      const title = n && n !== s.defaultName ? `${s.defaultName} ${n}` : s.defaultName;
      return csv(s.id === streamId ? `${title} [stream]` : title);
    });
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, `\ufeff${[...FIXED, ...cols].join(',')}\r\n`, { flag: 'wx' });
    } catch (err) {
      lastError = `Could not create the recording: ${err.message}`;
      onStatus(status());
      return status();
    }
    run = { file, startedAt: d.getTime(), part: '', heard: '', rows: 0, buffer: [], writing: Promise.resolve(), peaks: new Float64Array(STRIPS.length), fresh: false };
    run.timer = setInterval(tick, tickMs);
    onStatus(status());
    return status();
  }

  function meters({ bank, values }) {
    if (!run) return;
    for (let i = 0; i < STRIPS.length; i++) {
      const [b, idx] = STRIPS[i].meter;
      if (b !== bank) continue;
      const v = STRIPS[i].kind === 'main' ? Math.max(values[idx] || 0, values[idx + 1] || 0) : values[idx] || 0;
      if (v > run.peaks[i]) run.peaks[i] = v;
    }
    run.fresh = true;
  }

  function tick() {
    if (!run.fresh) return; // console away: leave a gap rather than invent silence
    const d = now();
    const secs = Math.round((d.getTime() - run.startedAt) / 1000);
    run.buffer.push([clock(d), secs, csv(run.part), run.heard, ...Array.from(run.peaks, (p) => toDb(p).toFixed(1))].join(','));
    run.peaks.fill(0);
    run.fresh = false;
    run.rows++;
    if (run.buffer.length >= FLUSH_ROWS) flush(run);
    if (secs >= MAX_HOURS * 3600) stop();
  }

  function flush(r) {
    if (!r.buffer.length) return r.writing;
    const text = `${r.buffer.join('\r\n')}\r\n`;
    r.buffer = [];
    r.writing = r.writing
      .then(() => fs.promises.appendFile(r.file, text))
      .catch((err) => {
        if (run !== r) return;
        lastError = `Recording stopped: ${err.message}`;
        clearInterval(r.timer);
        run = null;
        onStatus(status());
      });
    return r.writing;
  }

  async function stop() {
    if (!run) return status();
    const r = run;
    clearInterval(r.timer);
    run = null;
    await flush(r);
    onStatus(status());
    return status();
  }

  /** On quit there is no time for background writes to finish. */
  async function close() {
    if (run) await stop();
  }

  function mark(part) {
    if (!run) return status();
    run.part = String(part || '').slice(0, 40);
    onStatus(status());
    return status();
  }
  function heard(kind) {
    if (run) run.heard = kind === 'song' || kind === 'speech' ? kind : '';
  }

  const valid = (name) => typeof name === 'string' && /^service-[\d-]+\.csv$/.test(name);

  async function list() {
    let names = [];
    try {
      names = (await fs.promises.readdir(dir)).filter(valid);
    } catch {
      return [];
    }
    names.sort().reverse();
    return Promise.all(names.slice(0, 60).map(async (name) => ({ name, size: (await fs.promises.stat(path.join(dir, name))).size, current: run ? path.basename(run.file) === name : false })));
  }

  async function read(name) {
    if (!valid(name)) return null;
    if (run && path.basename(run.file) === name) await flush(run);
    return summarize(await fs.promises.readFile(path.join(dir, name), 'utf8'));
  }

  return { start, stop, close, mark, heard, meters, status, list, read };
}

const powerMean = (sum, n) => (n ? 10 * Math.log10(sum / n) : null);

/** What the review screen shows: the stream level over time, and averages per part. */
function summarize(text, maxPoints = 900) {
  const lines = text.replace(/^\ufeff/, '').split(/\r?\n/).filter(Boolean);
  const names = parseLine(lines.shift() || '').slice(FIXED.length);
  let streamCol = names.findIndex((n) => n.endsWith('[stream]'));
  if (streamCol < 0) streamCol = names.findIndex((n) => n.startsWith('Main LR'));
  const parts = [];
  const secs = [];
  const level = [];
  const heard = [];
  for (const line of lines) {
    const cells = parseLine(line);
    if (cells.length !== names.length + FIXED.length) continue; // cut off mid-write
    const t = Number(cells[1]);
    let p = parts.at(-1);
    if (!p || p.name !== cells[2]) {
      p = { name: cells[2], from: t, to: t, clock: cells[0], cols: names.map(() => ({ sum: 0, n: 0, max: FLOOR_DB, clips: 0 })) };
      parts.push(p);
    }
    p.to = t;
    for (let i = 0; i < names.length; i++) {
      const db = Number(cells[i + FIXED.length]);
      const c = p.cols[i];
      if (db > c.max) c.max = db;
      if (db >= CLIP_DB) c.clips++;
      if (db > ACTIVE_DB) {
        c.sum += Math.pow(10, db / 10);
        c.n++;
      }
    }
    secs.push(t);
    level.push(Number(cells[streamCol + FIXED.length]));
    heard.push(cells[3]);
  }
  // Keep the loudest second of each group, so clips stay visible in the graph.
  const step = Math.max(1, Math.ceil(secs.length / maxPoints));
  const points = [];
  for (let i = 0; i < secs.length; i += step) points.push({ t: secs[i], db: Math.max(...level.slice(i, i + step)), heard: heard[i] });
  return {
    names, streamCol, points, step,
    seconds: secs.length ? secs.at(-1) - secs[0] : 0,
    parts: parts.map((p) => ({ name: p.name, clock: p.clock, from: p.from, to: p.to, cols: p.cols.map((c) => ({ avg: powerMean(c.sum, c.n), max: c.max, clips: c.clips, active: c.n })) })),
  };
}

module.exports = { createRecorder, summarize };
