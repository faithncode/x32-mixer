// Runs the End of service check in every mode, and the other features once. A window opens for each one.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const electron = require('electron'); // from Node this is the path to the binary

const modes = process.argv.slice(2);
let failed = 0;
const OWN_FILE = { features: 'features.js', leveling: 'leveling.js' };
for (const mode of modes.length ? modes : ['clean', 'lossy', 'byhand', 'slow', 'lossyback', 'handmove', 'features', 'leveling']) {
  const r = spawnSync(electron, [path.join(__dirname, OWN_FILE[mode] || 'end-of-service.js')], {
    env: { ...process.env, MODE: mode },
    encoding: 'utf8',
    timeout: 90000,
  });
  const line = (r.stdout || '').split('\n').find((l) => /^(PASS|FAIL) /.test(l));
  console.log(line || `FAIL ${mode}: no result (${r.error ? r.error.message : `exit ${r.status}`})`);
  if (!line || line.startsWith('FAIL') || r.status !== 0) failed++;
}
process.exit(failed ? 1 : 0);
