// End of service, run inside the real app against the emulator: npm run test:e2e
// MODE: clean | lossy (the first two "send off" messages per channel are lost) |
// byhand (a send switched back on while another mute group held it) | slow (every
// console reply is late) | lossyback (unmute messages are lost) | handmove (a
// fader is moved during the fade and must be left alone)
const { app } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'x32-e2e-')));
const ROOT = path.join(__dirname, '..', '..');
const MODE = process.env.MODE || 'clean';
const problems = [];
const expect = (ok, what) => { if (!ok) problems.push(what); };
const { X32Client } = require(path.join(ROOT, 'src/main/x32client'));
const realSet = X32Client.prototype.set;
const lost = {};
X32Client.prototype.set = function (path, value, type) {
  if (MODE === 'lossy' && /\/mix\/15\/on$/.test(path) && value === 0 && (lost[path] = (lost[path] || 0) + 1) <= 2) {
    this.state.set(path, value);
    return;
  }
  return realSet.call(this, path, value, type);
};
const { startEmulator } = require(path.join(ROOT, 'tools/x32-emulator'));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let client;
if (MODE === 'slow' || MODE === 'lossyback') {
  const realPacket = X32Client.prototype._onPacket;
  if (MODE === 'slow') X32Client.prototype._onPacket = function (buf) { const b = Buffer.from(buf); setTimeout(() => realPacket.call(this, b), 400); };
  if (MODE === 'lossyback') X32Client.prototype.set = function (path, value, type) {
    if (/\/mix\/15\/on$/.test(path) && value === 1 && this.armed && (lost[path] = (lost[path] || 0) + 1) <= 2) { this.state.set(path, value); return; }
    return realSet.call(this, path, value, type);
  };
}
const realConnect = X32Client.prototype.connect;
X32Client.prototype.connect = function (...a) { client = this; return realConnect.apply(this, a); };
app.on('browser-window-created', (_e, w) => {
  w.webContents.on('console-message', (_e2, level, msg) => level >= 2 && console.log('[renderer]', msg));
  w.webContents.once('did-finish-load', async () => {
    const js = (c) => w.webContents.executeJavaScript(`(async()=>{${c}})()`);
    try {
      const port = 10100 + Math.floor(Math.random() * 500);
      await startEmulator(port, { quiet: true });
      await pause(1500);
      await js(`await window.x32.connect('127.0.0.1',${port})`);
      await pause(1500);
      await js(`sermon.bus=15; saveSermon(); outro.playback=['auxin7']; outro.fadeSec=3; saveOutro(); await load(outroPaths(15)); await new Promise(r=>setTimeout(r,700));
        for (const n of [1,2,3]) { setParam(X32.sendLevel(srcStrip('ch'+n),15), X32.dbToFader(0)); setParam(X32.sendOn(srcStrip('ch'+n),15),1); }`);
      if (MODE === 'byhand') await js(`busGroups(15).mutes.push({id:'x',name:'Band',members:['ch2'],muted:true}); reconcileMutes(15); setParam(X32.sendOn(srcStrip('ch2'),15),1); saveMix()`);
      await pause(500);
      await js(`startOutro()`);
      if (MODE === "handmove") { await pause(1500); await js(`apply(X32.sendLevel(srcStrip("ch3"),15), 0.95)`); }
      await pause(9000);
      if (MODE === "handmove") console.log("hand-moved sends:", await js(`return Object.entries(outro.sends).filter(([,e])=>e.skip).map(([id])=>id)`));
      // Ask the console itself, not the app's idea of it.
      const truth = [1, 2, 3].map((n) => `/ch/0${n}/mix/15`);
      for (const p of truth) { client.state.delete(p + '/on'); client.state.delete(p + '/level'); client.query([p + '/on', p + '/level']); }
      await pause(700);
      console.log(MODE, 'phase', await js(`return outro.phase`), 'console says:', truth.map((p, i) => `ch${i + 1} ${client.state.get(p + '/on') ? 'ON' : 'muted'} @${client.state.get(p + '/level').toFixed(2)}`).join(', '));
      console.log(MODE, 'sends skipped as hand-moved:', await js(`return Object.values(outro.sends).filter(e=>e.skip).length`), 'of', await js(`return Object.keys(outro.sends).length`));
      const on = () => truth.map((p) => client.state.get(p + '/on'));
      const hand = MODE === 'handmove';
      expect(await js(`return outro.phase`) === 'ended', 'the fade did not finish');
      expect(on().every((v, i) => v === (hand && i === 2 ? 1 : 0)), 'wrong sends muted after the fade: ' + on());
      for (const i of hand ? [0, 1] : [0, 1, 2]) expect(Math.abs(client.state.get(truth[i] + '/level') - 0.75) < 0.01, `ch${i + 1} level not put back`);
      client.armed = true;
      await js(`currentBus=15; showView('sends'); renderBusBar(); renderSends()`);
      await js(`[...document.querySelectorAll('#busbar button')].find(b=>b.textContent==='End of service').click()`);
      await pause(9000);
      for (const p of truth) { client.state.delete(p + '/on'); client.query([p + '/on']); }
      await pause(900);
      console.log(MODE, 'after unmute: phase', await js(`return outro.phase`), 'console says:', truth.map((p, i) => `ch${i + 1} ${client.state.get(p + '/on') ? 'ON' : 'muted'}`).join(', '));
      // In 'byhand', ch2 is also in the still-muted group "Band", so it stays muted.
      expect(on().every((v, i) => v === (MODE === 'byhand' && i === 1 ? 0 : 1)), 'wrong sends after unmute: ' + on());
    } catch (e) { problems.push(e.message); }
    console.log(problems.length ? `FAIL ${MODE}: ${problems.join('; ')}` : `PASS ${MODE}`);
    app.exit(problems.length ? 1 : 0);
  });
});
require(path.join(ROOT, 'src/main/main.js'));
