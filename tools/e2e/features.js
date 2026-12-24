// The newer tools, used inside the real app against the emulator: FX rack, mix
// copy, channel presets, moving faders together, DCA spill, live spectrum, level
// recorder. Results are read back from the console, not from the app's own idea.
const { app } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const USER = fs.mkdtempSync(path.join(os.tmpdir(), 'x32-e2e-'));
process.env.X32_USERDATA = USER;
app.setPath('userData', USER);
const ROOT = path.join(__dirname, '..', '..');
const { X32Client } = require(path.join(ROOT, 'src/main/x32client'));
const { startEmulator } = require(path.join(ROOT, 'tools/x32-emulator'));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];
const check = (ok, what) => { console.log(ok ? 'ok  ' : 'BAD ', what); if (!ok) problems.push(what); };
const near = (a, b, tol = 0.01) => typeof a === 'number' && Math.abs(a - b) <= tol;
let client;
const realConnect = X32Client.prototype.connect;
X32Client.prototype.connect = function (...a) { client = this; return realConnect.apply(this, a); };

app.on('browser-window-created', (_e, w) => {
  w.webContents.on('console-message', (_e2, level, msg) => { if (level >= 2 && !/Security Warning/.test(msg)) check(false, `renderer: ${msg}`); });
  w.webContents.once('did-finish-load', async () => {
    const js = (c) => w.webContents.executeJavaScript(`(async()=>{${c}})()`);
    const ask = async (...paths) => {
      await pause(300); // let the app's last changes go out first
      for (const p of paths) client.state.delete(p);
      client.query(paths);
      for (let i = 0; i < 30 && !paths.every((p) => client.state.has(p)); i++) await pause(100);
      return paths.map((p) => client.state.get(p));
    };
    const click = (sel, text) => js(`const b=[...document.querySelectorAll(${JSON.stringify(sel)})].filter(b=>b.textContent.trim()===${JSON.stringify(text)}).at(-1); if(!b) throw new Error('no button ${text}'); b.click()`);
    try {
      const port = 10700 + Math.floor(Math.random() * 500);
      await startEmulator(port, { quiet: true });
      await pause(1500);
      await js(`await window.x32.connect('127.0.0.1',${port})`);
      await pause(1500);

      // FX: lists are whole numbers, a new effect brings its own settings.
      await js(`showView('fx'); openFxSlot(5)`);
      await pause(500);
      check(await js(`return document.querySelectorAll('.geq-band').length`) === 32, 'graphic EQ shows 31 bands and a master');
      await js(`openFxSlot(2)`);
      await pause(400);
      await click('.fx-selector button', 'Cross');
      const mode = await js(`return X32FX.defOf(2, state.get(X32.fxTypePath(2))).params.findIndex(p=>p.label==='Mode')+1`);
      const modePath = await js(`return X32.fxParPath(2, ${mode})`);
      check((await ask(modePath))[0] === 1, 'effect switch reaches the console as a whole number');
      await js(`openFxSlot(5); openFxPicker(5)`);
      const target = await js(`return [...document.querySelectorAll('.fx-pick')].find(b=>!b.classList.contains('active')).textContent`);
      await click('.fx-pick', target);
      await click('.modal button', 'Change effect');
      await pause(1200);
      check(await js(`return fxTypeName(5)`) === target && await js(`return document.querySelector('.fx-plate-name').textContent`) === target, `slot 5 changed to ${target}`);
      check(await js(`return X32FX.defOf(5, state.get(X32.fxTypePath(5))).params.every((_, i) => known(X32.fxParPath(5, i+1)))`), 'the new effect’s settings were read');

      // Monitor mix copy and undo.
      const lv = (ch, bus) => `/ch/${String(ch).padStart(2, '0')}/mix/${String(bus).padStart(2, '0')}/level`;
      const on = (ch, bus) => lv(ch, bus).replace('level', 'on');
      await js(`const s=srcStrip; await loadAll([...mixPaths(3),...mixPaths(4)]); setParam(X32.sendLevel(s('ch1'),3),0.6); setParam(X32.sendLevel(s('ch2'),3),0.3); setParam(X32.sendOn(s('ch2'),3),0); setParam(X32.sendLevel(s('ch1'),4),0.2)`);
      await pause(400);
      await js(`currentBus=4; showView('sends'); openMixTools(4); document.querySelector('.mix-copy select').value='3'`);
      await click('.modal button', 'Copy here');
      await click('.modal button', 'Copy mix');
      await pause(3000);
      let r = await ask(lv(1, 4), lv(2, 4), on(2, 4));
      check(near(r[0], 0.6) && near(r[1], 0.3) && r[2] === 0, `mix copied (${r})`);
      await js(`openMixTools(4)`);
      await click('.modal button', 'Undo the last change to this mix');
      await pause(3000);
      r = await ask(lv(1, 4), on(2, 4));
      check(near(r[0], 0.2) && r[1] === 1, `mix copy undone (${r})`);
      await js(`busGroups(4).mutes.push({id:'m',name:'M',members:['ch1'],muted:true}); reconcileMutes(4); await writeMix(4, {ch1:{level:0.9,on:1}}, 'x')`);
      r = await ask(lv(1, 4), on(1, 4));
      check(near(r[0], 0.2) && r[1] === 0, 'a mix with a muted group is left alone');

      // Channel preset: save, spoil, load only the EQ.
      await js(`showView('mixer'); const p='/ch/09'; await loadAll([p+'/eq/2/g',p+'/dyn/thr']); setParam(p+'/eq/2/g',0.7); setParam(p+'/dyn/thr',0.5); openChannelPresets(srcStrip('ch9')); document.querySelector('.preset-save input').value='Test'`);
      await click('.modal button', 'Save');
      await pause(1500);
      await js(`setParam('/ch/09/eq/2/g',0.2); setParam('/ch/09/dyn/thr',0.9)`);
      for (const t of ['Compressor', 'Gate', 'Trim & low cut']) await click('.preset-scope button', t);
      await click('.preset-row button', 'Load');
      await click('.modal button', 'Load');
      await pause(2500);
      r = await ask('/ch/09/eq/2/g', '/ch/09/dyn/thr');
      check(near(r[0], 0.7, 0.02) && near(r[1], 0.9, 0.02), `preset loaded the EQ and nothing else (${r})`);
      await js(`document.querySelectorAll('.modal-back').forEach(m=>m.remove())`);

      // Move together: same number of dB, and the balance survives the bottom.
      await js(`const d=X32.dbToFader; setParam('/ch/05/mix/fader',d(-10)); setParam('/ch/06/mix/fader',d(-20)); setGang(true); toggleGang('ch5'); toggleGang('ch6');
        const mv=(x)=>{gangFader('/ch/05/mix/fader',d(x)); setParam('/ch/05/mix/fader',d(x));}; mv(-5); window.__a=X32.faderToDb(state.get('/ch/06/mix/fader')); mv(-85); mv(-10); setGang(false)`);
      check(near(await js('return window.__a'), -15, 0.3), 'second fader moved by the same dB');
      r = await ask('/ch/06/mix/fader');
      check(near(await js(`return X32.faderToDb(${r[0]})`), -20, 0.3), `balance is kept after going to the bottom and back (${r})`);

      // DCA spill.
      await js(`await spillDca(1)`);
      check(await js(`return [...document.querySelectorAll('#mixerStrips [data-strip]')].map(e=>e.dataset.strip).join()`) === 'ch1,ch2,ch3,ch4', 'spill shows only the DCA’s channels');
      await js(`await spillDca(null)`);
      check(await js(`return document.querySelectorAll('#mixerStrips [data-strip]').length`) >= 8, 'spill goes back to all channels');

      // Live spectrum: borrowed analyzer is given back.
      const src = '/-stat/rtasource';
      const [before] = await ask(src);
      await js(`store.setItem('spectrum','true'); select('ch6','eq')`);
      await pause(1500);
      check(await js(`return (meterValues[15]||[]).length`) === 100, 'spectrum data arrives');
      check((await ask(src))[0] === 5, 'analyzer follows the open channel');
      await js(`toggleSelect('ch6')`);
      await pause(800);
      const [after] = await ask(src);
      check(after === before, `analyzer goes back to its earlier source (${before} → ${after})`);

      // Recorder: off by default, writes one row a second, summary by part.
      check(!(await js(`return (await window.x32.recorder.status()).on`)), 'recorder is off by default');
      await js(`showView('levels')`);
      await click('#levelsView button', 'Start recording');
      await pause(300);
      await click('.rec-parts button', 'Worship');
      await pause(3200);
      await click('.rec-parts button', 'Sermon');
      await pause(3200);
      await click('#levelsView button', 'Stop');
      await pause(600);
      const rec = await js(`const l=await window.x32.recorder.list(); return {n:l.length, d:await window.x32.recorder.read(l[0].name)}`);
      check(rec.n === 1 && rec.d.points.length >= 5 && rec.d.points.length <= 8, `one row a second (${rec.d.points.length} rows in 6.7 s)`);
      check(rec.d.parts.map((p) => p.name).filter(Boolean).join() === 'Worship,Sermon', 'parts are kept apart');
      check(!(await js(`return recStatus.on`)), 'recorder stopped');

      // Compressor and gate pictures: dragging sets the threshold on the console.
      for (const kind of ['dyn', 'gate']) {
        await js(`showView('mixer'); setParam('/ch/01/${kind}/on',1); setParam('/ch/01/${kind}/thr',0.5); detailTab='${kind}'; if (selectedId!=='ch1') select('ch1','${kind}'); else renderDetail('ch1');`);
        await pause(900);
        const painted = await js(`return [...document.querySelectorAll('.dyn-view canvas')].map(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let n=0; for(let i=3;i<d.length;i+=4) if(d[i]) n++; return n;})`);
        check(painted.length === 2 && painted.every((n) => n > 200), `${kind} pictures are drawn (${painted})`);
        await js(`const c=document.querySelector('.dyn-curve'), r=c.getBoundingClientRect(); const f=(t,o,x)=>o.dispatchEvent(new PointerEvent(t,{bubbles:true,button:0,pointerId:7,clientX:x,clientY:r.top+20})); f('pointerdown',c,r.left+r.width/2); f('pointermove',window,r.left+r.width*0.75); f('pointerup',window,r.left+r.width*0.75)`);
        const [thr] = await ask(`/ch/01/${kind}/thr`);
        check(near(thr, 0.75, 0.02), `${kind} threshold follows the drag (${thr})`);
      }

      // Bus levels: own targets for worship and sermon, and one clear word per bus.
      await js(`const s=X32.STRIP_BY_ID.bus6; await loadAll([s.fader,s.on]); await new Promise(r=>setTimeout(r,400)); setParam(s.on,1); setParam(s.fader,0.75); boardCfg().mode='song'; showView('buses')`);
      await pause(11000);
      await click('#busesView button', 'Save levels now as worship targets');
      const word = async (id) => {
        const [w, conn, view] = await js(`return [boardEls.cards.get('${id}').el.dataset.st, connState, currentView]`);
        console.log('    ', id, w, conn, view);
        return w;
      };
      const t0 = await js(`return board.targets.bus6`);
      check(typeof t0.song === 'number' && t0.speech === undefined, `worship target saved, sermon left empty (${JSON.stringify(t0)})`);
      check(await word('bus6') === 'good', 'at target reads good');
      await js(`setBoardTarget('bus6', board.targets.bus6.song + 12)`);
      await pause(3000);
      check(await word('bus6') === 'low' && /Low: /.test(await js(`return boardEls.sum.textContent`)), 'below target reads low, and is named at the top');
      await click('#busesView .segmented button', 'Sermon');
      check(await word('bus6') === 'none', 'sermon has its own targets');
      await js(`boardEls.cards.get('bus6').unused.click()`);
      check(await word('bus6') === 'unused', 'a bus can be left out of the sermon');
      const [bf] = await ask('/bus/06/mix/fader');
      check(near(bf, 0.75), 'watching does not move the fader');
      await js(`boardEls.cards.get('bus6').el.querySelectorAll('.bb-step')[3].click()`);
      check(near(await js(`return X32.faderToDb(${(await ask('/bus/06/mix/fader'))[0]})`), 1, 0.3), 'plus moves the fader 1 dB');

      // Speech loudness: stream fader first, nothing else touched, Undo puts it back.
      const db = (v) => js(`return X32.faderToDb(${v})`);
      await js(`Object.assign(sermon,{bus:5,channels:['ch1'],music:[],mode:'speech',on:false,speechGoal:-12}); await loadAll([...sermonPaths(),'/bus/05/mix/fader']); await new Promise(r=>setTimeout(r,400)); setParam('/ch/01/mix/on',1); setParam('/ch/01/mix/fader',0.75); setParam('/bus/05/mix/on',1); setParam('/bus/05/mix/fader',X32.dbToFader(-25)); setParam(sermonOnPath('ch1'),1); setParam(sermonSend('ch1'),0.75); showView('sermon')`);
      const kept = ['/headamp/000/gain', '/ch/01/mix/fader', lv(1, 5)];
      const was = await ask(...kept);
      await pause(6500);
      const plan = await js(`const n=boostNow(); return n && n.plan`);
      check(plan && plan.faderAdd > 1 && !Object.keys(plan.sendAdds).length, `plan uses the stream fader first (${JSON.stringify(plan)})`);
      await click('.boost-foot button', 'Raise it');
      await pause(1200); // it reads the console first
      const [still] = await ask('/bus/05/mix/fader');
      check(near(await db(still), -25, 0.3), 'nothing moves before the answer');
      const want = await js(`return boostNow().plan.faderAdd`);
      await click('.modal button', 'Raise it');
      for (let i = 0; i < 60 && (i < 3 || await js(`return Boolean(boostRun)`)); i++) await pause(250);
      const up = await db((await ask('/bus/05/mix/fader'))[0]);
      check(up > -24 && up <= -25 + want + 2, `stream fader raised (${up.toFixed(1)} dB, planned about ${(-25 + want).toFixed(1)})`);
      const now = await ask(...kept);
      check(JSON.stringify(now) === JSON.stringify(was), `gain, room fader and send unchanged (${now})`);
      await click('.boost-foot button', 'Undo');
      for (let i = 0; i < 60 && (i < 3 || await js(`return Boolean(boostRun)`)); i++) await pause(250);
      check(near(await db((await ask('/bus/05/mix/fader'))[0]), -25, 0.3), 'Undo puts the stream fader back');
    } catch (e) { problems.push(e.message); console.log(e.stack); }
    console.log(problems.length ? `FAIL features: ${problems.join('; ')}` : 'PASS features');
    app.exit(problems.length ? 1 : 0);
  });
});
require(path.join(ROOT, 'src/main/main.js'));
