// Keep voices even, with the speaking mics inside mix DCAs, and the fader strips.
// Compares everything the console holds before and after, so a change to the room,
// a gain knob or another mix is caught wherever it happens.
const { app } = require('electron');
const dgram = require('node:dgram');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const USER = fs.mkdtempSync(path.join(os.tmpdir(), 'x32-e2e-'));
process.env.X32_USERDATA = USER;
app.setPath('userData', USER);
const ROOT = path.join(__dirname, '..', '..');
const { startEmulator } = require(path.join(ROOT, 'tools/x32-emulator'));
const X32 = require(path.join(ROOT, 'src/shared/x32'));
const osc = require(path.join(ROOT, 'src/main/osc'));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];
const check = (ok, what) => { console.log(ok ? 'ok  ' : 'BAD ', what); if (!ok) problems.push(what); };

app.on('browser-window-created', (_e, w) => {
  w.webContents.on('console-message', (_e2, level, msg) => { if (level >= 2 && !/Security Warning/.test(msg)) check(false, `renderer: ${msg}`); });
  w.webContents.once('did-finish-load', async () => {
    const js = (c) => w.webContents.executeJavaScript(`(async()=>{${c}})()`);
    try {
      const port = 11800 + Math.floor(Math.random() * 400);
      const { state } = await startEmulator(port, { quiet: true });
      const SEND = '/ch/17/mix/06/level';
      const db = (p) => X32.faderToDb(state.get(p));
      const near = (p, want, tol, what) => check(Math.abs(db(p) - want) <= tol, `${what} (${db(p).toFixed(1)} dB, expected ${want})`);
      for (const c of ['17', '18']) {
        state.set(`/ch/${c}/mix/06/level`, 0.75);
        state.set(`/ch/${c}/mix/fader`, 0.5);
      }
      state.set('/ch/18/mix/on', 0); // a second mic that nobody uses
      await pause(1200);
      await js(`await window.x32.connect('127.0.0.1',${port})`);
      await pause(1500);
      const before = new Map(state);
      const changed = () => [...state].filter(([p, v]) => before.get(p) !== v && !p.startsWith('/-')).map(([p]) => p);

      await js(`Object.assign(busGroups(6), { dcas: [{ id: 'm', name: 'Mains', pos: 0.75, muted: false, members: ['ch17','ch18'] }] }); saveMix();
        Object.assign(sermon, { bus: 6, channels: ['ch17','ch18'], roles: { ch17: 'Pastor', ch18: 'Translator' }, music: ['ch1'], mode: 'speech', target: -6, maxBoost: 6, maxCut: 6, speechGoal: -8 });
        showView('sermon'); await setSermonOn(true)`);
      await pause(6500);
      near(SEND, 6, 0.4, 'a quiet mic in a mix DCA is turned up, no more than allowed');
      check(changed().join() === SEND, `nothing else on the console moved (${changed()})`);
      const doing = await js(`return liveEls.voices.textContent`);
      check(!/Everyone is even/.test(doing), `the switch says what it does (${doing})`);
      check(await js(`return boostEls.mic.n.textContent`) === 'Pastor', 'the loudness card hears the mic');
      check(!/Left alone: it is in/.test(await js(`return document.querySelector('.live-voices').textContent`)), 'no voice is left out for being in a mix DCA');

      // The mix DCA still moves the person, on top of the correction.
      await js(`currentBus=6; showView('sends')`);
      await pause(1200);
      await js(`moveMixDca(6, busGroups(6).dcas[0], X32.dbToFader(-5))`);
      await pause(2200);
      near(SEND, 1, 0.4, 'the mix DCA moves the mic and keeps the correction');

      // An old value arriving late is not a hand move.
      await js(`apply(sermonSend('ch17'), X32.dbToFader(-20))`);
      await pause(2200);
      near(SEND, 1, 0.4, 'a late reply changes nothing');
      check(await js(`return Math.abs(sermon.corr.ch17 - 6) < 0.4`), 'the correction survives a late reply');

      await js(`await setSermonOn(false)`);
      await pause(4000);
      near(SEND, -5, 0.3, 'turning it off returns to the DCA level');
      await js(`moveMixDca(6, busGroups(6).dcas[0], 0.75)`);
      await pause(400);
      near(SEND, 0, 0.3, 'the DCA back at 0 gives the first level again');

      // Somebody moves the send on the console: that becomes the person's level.
      await js(`await setSermonOn(true)`);
      await pause(4500);
      const sock = dgram.createSocket('udp4');
      sock.send(osc.encode(SEND, [{ type: 'f', value: X32.dbToFader(-12) }]), port, '127.0.0.1');
      await pause(5000);
      near(SEND, -6, 0.6, 'a hand move is the new level, corrected from there');
      await js(`await setSermonOn(false)`);
      await pause(4000);
      near(SEND, -12, 0.3, 'and it is what remains when leveling is off');
      sock.close();
      check(changed().every((p) => p === SEND || p === '/ch/18/mix/06/level'), `the room, gains and other mixes never moved (${changed()})`);

      // Strips: gain is shown but can't be moved by accident; pictures open their tab.
      const strip = `document.querySelector('#sendStrips [data-strip=ch3]')`;
      const gain = X32.fmtDb(X32.PARAMS.headamp.map.toUnit(state.get(X32.headampPath(2, 'gain'))));
      check(await js(`return ${strip}.querySelector('.strip-gain span').textContent`) === gain, `gain is shown (${gain})`);
      const drag = (sel, dy) => js(`const t=${strip}.querySelector('${sel}'), r=t.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+r.height/2; const f=(n,o,y)=>o.dispatchEvent(new PointerEvent(n,{bubbles:true,button:0,pointerId:9,clientX:x,clientY:y})); f('pointerdown',t,y); f('pointermove',window,y+${dy}); f('pointerup',window,y+${dy})`);
      await drag('.strip-gain', -40);
      await js(`${strip}.querySelector('.strip-gain').click()`);
      check(await js(`return selectedId==='ch3' && detailTab==='input'`), 'clicking the gain opens Input');
      await js(`select(null); ${strip}.querySelector('.dyn-thumb').click()`);
      check(await js(`return selectedId==='ch3' && detailTab==='dyn'`), 'clicking the compressor picture opens Compressor');
      await js(`select(null)`);
      await pause(300);
      check(state.get(X32.headampPath(2, 'gain')) === before.get(X32.headampPath(2, 'gain')), 'the gain did not move');
      await drag('.fader-cap', -40);
      await pause(300);
      check(state.get('/ch/03/mix/06/level') > before.get('/ch/03/mix/06/level') + 0.03, 'dragging the fader moves the send');
      check(state.get('/ch/03/mix/fader') === before.get('/ch/03/mix/fader'), 'and not the room fader');
      const tops = await js(`return ['.fader','.toggle','.strip-head'].map(q=>new Set([...document.querySelectorAll('#view-sends .strip')].map(s=>Math.round(s.querySelector(q).getBoundingClientRect().top))).size)`);
      check(tops.every((n) => n === 1), `all strips line up (${tops})`);
      // A page of canvases makes Monitor mixes slow: the browser layers each one.
      check(await js(`return document.querySelectorAll('.strip canvas').length`) === 0, 'the strips use no canvases');
      check(await js(`return [...document.querySelectorAll('#sendStrips .thumb-line')].every((l) => l.getAttribute('d'))`), 'every EQ and compressor picture is drawn');

      const redrawn = await js(`showView('mixer'); showView('sends'); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))); let n=0; const mo=new MutationObserver((l)=>{n+=l.length}); mo.observe(document.getElementById('view-sends'),{childList:true,characterData:true,subtree:true}); await new Promise(r=>setTimeout(r,2500)); mo.disconnect(); return n`);
      check(redrawn < 10, `opening Monitor mixes again does not rewrite what is already shown (${redrawn} changes)`);

      // A Bible reader is aimed below the others by the chosen amount.
      state.set('/ch/18/mix/on', 1);
      await js(`await load(['/ch/18/mix/on']); showView('sermon')`);
      const aim = (below) => js(`sermon.roles.ch18='Bible reader'; sermon.readerBelow=${below}; Object.assign(sermon,{target:-14,maxBoost:12,maxCut:12,speed:'fast'}); if(!sermon.on) await setSermonOn(true); await new Promise(r=>setTimeout(r,9000)); const at=(id)=>sermonLive.get(id).level+sermon.corr[id]; return [at('ch17'),at('ch18')]`);
      const [p0, r0] = await aim(0);
      check(Math.abs(p0 - r0) < 2, `0 dB: the reader is level with the pastor (${p0.toFixed(1)}, ${r0.toFixed(1)})`);
      const [p5, r5] = await aim(6);
      check(Math.abs(p5 - r5 - 6) < 2, `6 dB: the reader sits 6 dB below (${p5.toFixed(1)}, ${r5.toFixed(1)})`);
      check(await js(`return document.querySelector('.reader-level output') !== null || (renderSermonView(), document.querySelector('.reader-level output').textContent === '6 dB lower')`), 'the slider shows for a reader');
    } catch (e) { problems.push(e.message); console.log(e.stack); }
    console.log(problems.length ? `FAIL leveling: ${problems.join('; ')}` : 'PASS leveling');
    app.exit(problems.length ? 1 : 0);
  });
});
require(path.join(ROOT, 'src/main/main.js'));
