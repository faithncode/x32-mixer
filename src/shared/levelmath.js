// Pure level math: compressor / gate curves and the stream boost plan.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LevelMath = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MAX_DB = 10; // faders and sends stop here
  const PEAK_CEILING_DB = -3; // leave this much space under clipping

  /** Compressor output level (dB) for an input level, by the usual textbook curve. */
  function compOut(x, { thr, ratio, knee = 0, mgain = 0, mix = 1, expand = false }) {
    const over = x - thr;
    const w = knee * 2; // how wide the console's knee steps are is not documented
    let y = x;
    if (expand) {
      if (over < 0) y = x + over * (ratio - 1);
    } else if (w > 0 && Math.abs(over) < w / 2) y = x + ((1 / ratio - 1) * (over + w / 2) ** 2) / (2 * w);
    else if (over > 0) y = thr + over / ratio;
    y += mgain;
    if (mix >= 1) return y;
    return 20 * Math.log10(mix * 10 ** (y / 20) + (1 - mix) * 10 ** (x / 20));
  }

  const GATE_RATIOS = { EXP2: 2, EXP3: 3, EXP4: 4 };
  function gateOut(x, { thr, range, mode }) {
    if (mode === 'DUCK') return x >= thr ? x - range : x;
    if (x >= thr) return x;
    const r = GATE_RATIOS[mode];
    return x - (r ? Math.min(range, (thr - x) * (r - 1)) : range);
  }

  /**
   * How to bring speech on the stream up to `goal` without the gain knob: the
   * stream fader first (keeps the whole balance), then the speaking mics' sends.
   * Never plans past +10 dB, or past the peak ceiling. Never turns anything down.
   */
  function boostPlan({ loud, peak, goal, fader, sends }) {
    const wanted = goal - loud;
    const safe = PEAK_CEILING_DB - peak;
    const need = Math.max(0, Math.min(wanted, safe));
    if (need < 0.5) return { need: 0, wanted, faderAdd: 0, sendAdds: {}, reach: loud, limit: wanted >= 0.5 ? 'peak' : null };
    const faderAdd = Math.max(0, Math.min(need, MAX_DB - fader));
    const rest = need - faderAdd;
    const sendAdds = {};
    if (rest >= 0.05) for (const s of sends) sendAdds[s.id] = Math.max(0, Math.min(rest, MAX_DB - s.db));
    const adds = Object.values(sendAdds);
    const got = faderAdd + (adds.length ? Math.min(...adds) : 0);
    return { need, wanted, faderAdd, sendAdds, reach: loud + got, limit: got < need - 0.5 ? 'top' : wanted > safe + 0.5 ? 'peak' : null };
  }

  const SILENT_DB = -60;
  const BUS_OK_DB = 4; // this far either side of the target still counts as good

  /** One word for a bus. target: a number, null (not used in this part) or undefined (none yet). */
  function busStatus({ level, target, muted }) {
    if (target === null) return { key: 'unused', off: 0 };
    if (muted) return { key: 'muted', off: 0 };
    if (target === undefined) return { key: 'none', off: 0 };
    if (!(level > SILENT_DB)) return { key: 'silent', off: 0 };
    const off = level - target;
    return { key: off < -BUS_OK_DB ? 'low' : off > BUS_OK_DB ? 'high' : 'good', off };
  }

  return { SILENT_DB, BUS_OK_DB, busStatus, MAX_DB, PEAK_CEILING_DB, compOut, gateOut, boostPlan };
});
