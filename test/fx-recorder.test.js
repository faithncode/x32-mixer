const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const X32 = require('../src/shared/x32');
const X32FX = require('../src/shared/x32fx');
const osc = require('../src/main/osc');
const { createRecorder, summarize } = require('../src/main/recorder');

test('every effect either slot group offers is described and can be picked', () => {
  const listed = X32FX.FAMILIES.flatMap(([, codes]) => codes);
  for (const slot of [1, 5]) for (const code of X32FX.typesFor(slot)) {
    const def = X32FX.FX[code];
    assert.ok(def && def.params.length > 0 && def.params.length <= 64, code);
    assert.ok(listed.includes(code), `${code} is in the picker`);
  }
});

test('slots 1-4 and 5-8 use different effect lists', () => {
  assert.notStrictEqual(X32FX.codeOf(1, 0), X32FX.codeOf(5, 0));
});

test('effect values survive a round trip and show their range ends', () => {
  for (const def of Object.values(X32FX.FX)) for (const p of def.params) {
    if (X32FX.isInt(p)) continue;
    for (const v of [0, 0.25, 0.5, 1]) assert.ok(Math.abs(X32FX.fromUnit(p, X32FX.toUnit(p, v)) - v) < 1e-6, `${def.name} ${p.label}`);
  }
});

test('spectrum blob round trip', () => {
  const v = Array.from({ length: 100 }, (_, i) => -1 - i);
  assert.deepStrictEqual(osc.decodeRtaBlob(osc.encodeRtaBlob(v)), v);
  assert.strictEqual(X32.RTA_BANDS.length, 100);
});

test('recorder writes rows, leaves gaps and summarizes by part', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'x32-rec-'));
  const rec = createRecorder({ dir, tickMs: 20 });
  assert.strictEqual(rec.status().on, false);
  rec.start({ names: { ch1: 'Pastor, main' }, streamId: 'bus15' });
  const ch1 = X32.STRIP_BY_ID.ch1.meter;
  const values = new Array(100).fill(0);
  values[ch1[1]] = 0.1; // -20 dBFS
  rec.mark('Sermon');
  for (let i = 0; i < 6; i++) {
    rec.meters({ bank: ch1[0], values });
    await new Promise((r) => setTimeout(r, 25));
  }
  await new Promise((r) => setTimeout(r, 80)); // no meters: no rows
  await rec.stop();
  const [file] = await rec.list();
  const d = await rec.read(file.name);
  assert.ok(d.points.length >= 3 && d.points.length <= 6, `${d.points.length} rows`);
  const col = d.names.findIndex((n) => n.includes('Pastor, main'));
  assert.ok(col >= 0);
  assert.strictEqual(d.parts[0].name, 'Sermon');
  assert.ok(Math.abs(d.parts[0].cols[col].avg + 20) < 0.2);
  assert.ok(d.names[d.streamCol].endsWith('[stream]'));
  assert.strictEqual(await rec.read('../settings.json'), null);
});

test('summary skips a line cut off by a crash', () => {
  const d = summarize('Time,Seconds,Part,Heard,Main LR\r\n10:00:00,0,A,song,-20.0\r\n10:00:01,1,A,so');
  assert.strictEqual(d.points.length, 1);
});
