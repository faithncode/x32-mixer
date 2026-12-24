// X32 effects: types per slot, and each effect's parameters in console order.
// Names and ranges follow the unofficial X32/M32 OSC protocol document (4.02,
// console firmware 4.x). On the wire knobs are floats 0..1; switches and lists
// are integers.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.X32FX = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Slots 1-4 and 5-8 number their effects differently.
  const TYPES_A = ['HALL', 'AMBI', 'RPLT', 'ROOM', 'CHAM', 'PLAT', 'VREV', 'VRM', 'GATE', 'RVRS', 'DLY', '3TAP', '4TAP', 'CRS', 'FLNG', 'PHAS', 'DIMC', 'FILT', 'ROTA', 'PAN', 'SUB', 'D/RV', 'CR/R', 'FL/R', 'D/CR', 'D/FL', 'MODD', 'GEQ2', 'GEQ', 'TEQ2', 'TEQ', 'DES2', 'DES', 'P1A', 'P1A2', 'PQ5', 'PQ5S', 'WAVD', 'LIM', 'CMB', 'CMB2', 'FAC', 'FAC1M', 'FAC2', 'LEC', 'LEC2', 'ULC', 'ULC2', 'ENH2', 'ENH', 'EXC2', 'EXC', 'IMG', 'EDI', 'SON', 'AMP2', 'AMP', 'DRV2', 'DRV', 'PIT2', 'PIT'];
  const TYPES_B = ['GEQ2', 'GEQ', 'TEQ2', 'TEQ', 'DES2', 'DES', 'P1A', 'P1A2', 'PQ5', 'PQ5S', 'WAVD', 'LIM', 'FAC', 'FAC1M', 'FAC2', 'LEC', 'LEC2', 'ULC', 'ULC2', 'ENH2', 'ENH', 'EXC2', 'EXC', 'IMG', 'EDI', 'SON', 'AMP2', 'AMP', 'DRV2', 'DRV', 'PHAS', 'FILT', 'PAN', 'SUB'];
  const typesFor = (slot) => (slot <= 4 ? TYPES_A : TYPES_B);
  const SOURCES = ['Insert', ...Array.from({ length: 16 }, (_, i) => `Bus ${i + 1}`), 'Mono'];

  const L = (label, min, max, unit = '') => ({ kind: 'lin', label, min, max, unit });
  const G = (label, min, max, unit = '') => ({ kind: 'log', label, min, max, unit });
  const E = (label, options) => ({ kind: 'enum', label, options });
  const B = (label) => ({ kind: 'bool', label, options: ['Off', 'On'] });

  const FACTORS = ['1/4', '3/8', '1/2', '2/3', '1', '4/3', '3/2', '2', '3'];
  const FACTOR_VALUES = [1 / 4, 3 / 8, 1 / 2, 2 / 3, 1, 4 / 3, 3 / 2, 2, 3];
  const PATTERNS = ['1/4', '1/3', '3/8', '1/2', '2/3', '3/4', '1', '1/4X', '1/3X', '3/8X', '1/2X', '2/3X', '3/4X', '1X'];
  const GEQ_BANDS = ['20', '25', '31', '40', '50', '63', '80', '100', '125', '160', '200', '250', '315', '400', '500', '630', '800', '1k', '1k25', '1k6', '2k', '2k5', '3k15', '4k', '5k', '6k3', '8k', '10k', '12k5', '16k', '20k'];

  const LO = G('Lo cut', 10, 500, 'Hz');
  const HI = G('Hi cut', 200, 20000, 'Hz');
  const DAMP = G('Damping', 1000, 20000, 'Hz');
  const LEVEL = L('Level', -12, 12, 'dB');
  const MIX = L('Mix', 0, 100, '%');
  const reverb = (decay, size, diffuse = L('Diffuse', 1, 30)) => [L('Pre delay', 0, 200, 'ms'), decay, size, DAMP, diffuse, LEVEL, LO, HI];
  const geq = () => [...GEQ_BANDS.map((b) => L(b, -15, 15, 'dB')), L('Master', -15, 15, 'dB')];
  const chamber = [L('Pre delay', 0, 200, 'ms'), G('Decay', 0.1, 5, 's'), L('Size', 2, 100), DAMP, LO, MIX];
  const patDelay = [L('Time', 1, 3000, 'ms'), E('Pattern', PATTERNS), G('Feed hi cut', 1000, 20000, 'Hz'), L('Feedback', 0, 100, '%'), L('Cross feed', 0, 100, '%'), L('Balance', -100, 100)];
  const HZ = ['1k5', '2k', '3k', '4k', '5k'];
  const program = [B('Active'), L('Gain', -12, 12, 'dB'), L('Lo boost', 0, 10), E('Lo freq', ['20', '30', '60', '100']), L('Lo atten', 0, 10), L('Hi width', 0, 10), L('Hi boost', 0, 10), E('Hi freq', ['3k', '4k', '5k', '8k', '10k', '12k', '16k']), L('Hi atten', 0, 10), E('Atten freq', ['5k', '10k', '20k']), B('Transformer')];
  const midrange = [B('Active'), L('Gain', -12, 12, 'dB'), E('Lo freq', ['200', '300', '500', '700', '1k']), L('Lo boost', 0, 10), E('Mid freq', ['200', '300', '500', '700', '1k', '1k5', '2k', '3k', '4k', '5k', '7k']), L('Mid boost', 0, 10), E('Hi freq', HZ), L('Hi boost', 0, 10), B('Transformer')];
  const combinator = [
    B('Active'), E('Band solo', ['Off', '1', '2', '3', '4', '5']), MIX, L('Attack', 0, 19), G('Release', 20, 3000, 'ms'), B('Auto release'), L('SBC speed', 0, 10), B('SBC'), L('Xover', -50, 50), E('Slope', ['12', '48']),
    E('Ratio', ['1.1', '1.2', '1.3', '1.5', '1.7', '2', '2.5', '3', '3.5', '4', '5', '7', '10', 'LIM']), L('Threshold', -40, 0, 'dB'), L('Gain', -10, 10, 'dB'),
    ...['Low', 'Lo mid', 'Mid', 'Hi mid', 'High'].flatMap((b) => [L(`${b} thr`, -10, 10, 'dB'), L(`${b} gain`, -10, 10, 'dB'), B(`${b} lock`)]),
    E('Meter', ['GR', 'SBC', 'Peak']),
  ];
  const fair = [B('Active'), L('Input gain', -20, 20, 'dB'), L('Threshold', 0, 10), L('Time', 0, 6), L('Bias', 0, 100, '%'), L('Output gain', -18, 6, 'dB'), L('Balance', -100, 100)];
  const leisure = [B('Active'), L('Gain', 0, 100), L('Peak', 0, 100), E('Mode', ['Comp', 'Limit']), L('Output gain', -18, 6, 'dB')];
  const ultimo = [B('Active'), L('Input', -48, 0, 'dB'), L('Output', -48, 0, 'dB'), L('Attack', 1, 7), L('Release', 1, 7), E('Ratio', ['4', '8', '12', '20', 'All'])];
  const enhancer = [L('Out gain', -12, 12, 'dB'), L('Spread', 0, 100), L('Bass gain', 0, 100), L('Bass freq', 1, 50), L('Mid gain', 0, 100), L('Mid Q', 1, 50), L('Hi gain', 0, 100), L('Hi freq', 1, 50), B('Solo')];
  const exciter = [G('Tune', 1000, 10000, 'Hz'), L('Peak', 0, 100), L('Zero fill', 0, 100), L('Timbre', -50, 50), L('Harmonics', 0, 100), MIX, B('Solo')];
  const amp = [L('Preamp', 0, 10), L('Buzz', 0, 10), L('Punch', 0, 10), L('Crunch', 0, 10), L('Drive', 0, 10), L('Low', 0, 10), L('High', 0, 10), L('Level', 0, 10), B('Cabinet')];
  const tube = [L('Drive', 0, 100), L('Even', 0, 50), L('Odd', 0, 50), L('Gain', -12, 12, 'dB'), G('Lo cut', 20, 200, 'Hz'), G('Hi cut', 4000, 20000, 'Hz'), L('Lo gain', -12, 12, 'dB'), G('Lo freq', 50, 400, 'Hz'), L('Hi gain', -12, 12, 'dB'), G('Hi freq', 1000, 10000, 'Hz')];
  const pitch = [L('Semitones', -12, 12, 'st'), L('Cents', -50, 50, 'ct'), G('Delay', 1, 100, 'ms'), LO, G('Hi cut', 2000, 20000, 'Hz'), MIX];
  const wave = [L('Attack', -100, 100), L('Sustain', -100, 100), L('Gain', -24, 24, 'dB')];
  const octaver = [B('Active'), E('Range', ['Low', 'Mid', 'High']), L('Dry', 0, 100, '%'), L('Octave −1', 0, 100, '%'), L('Octave −2', 0, 100, '%')];
  const maxer = [B('Active'), L('Lo contour', 0, 10), L('Process', 0, 10), L('Out gain', -12, 12, 'dB')];

  // look: the panel style. dual: the list is one side, repeated for side B.
  const fx = (name, look, params, extra = {}) => ({ name, look, params, ...extra });
  const dual = (name, look, side, sides = ['A', 'B']) => ({ name, look, params: [...side, ...side], half: side.length, sides });

  const FX = {
    HALL: fx('Hall Reverb', 'reverb', [...reverb(G('Decay', 0.2, 5, 's'), L('Size', 2, 100)), G('Bass multi', 0.5, 2, '×'), L('Spread', 0, 50), L('Shape', 0, 250), L('Mod speed', 0, 100)]),
    PLAT: fx('Plate Reverb', 'reverb', [...reverb(G('Decay', 0.2, 10, 's'), L('Size', 2, 100)), G('Bass multi', 0.5, 2, '×'), G('Xover', 10, 500, 'Hz'), L('Mod', 0, 50), L('Mod speed', 0, 100)]),
    AMBI: fx('Ambience', 'reverb', [...reverb(G('Decay', 0.2, 7.3, 's'), L('Size', 2, 100)), L('Modulate', 0, 100), L('Tail gain', 0, 100)]),
    RPLT: fx('Rich Plate Reverb', 'reverb', [...reverb(G('Decay', 0.3, 29, 's'), L('Size', 4, 39)), G('Bass multi', 0.25, 4, '×'), L('Spread', 0, 50), L('Attack', 0, 100), L('Spin', 0, 100), L('Echo L', 0, 1200, 'ms'), L('Echo R', 0, 1200, 'ms'), L('Echo feed L', -100, 100, '%'), L('Echo feed R', -100, 100, '%')]),
    ROOM: fx('Room Reverb', 'reverb', [...reverb(G('Decay', 0.3, 29, 's'), L('Size', 4, 72)), G('Bass multi', 0.25, 4, '×'), L('Spread', 0, 50), L('Shape', 0, 250), L('Spin', 0, 100), L('Echo L', 0, 1200, 'ms'), L('Echo R', 0, 1200, 'ms'), L('Echo feed L', -100, 100, '%'), L('Echo feed R', -100, 100, '%')]),
    CHAM: fx('Chamber Reverb', 'reverb', [...reverb(G('Decay', 0.3, 29, 's'), L('Size', 4, 72)), G('Bass multi', 0.25, 4, '×'), L('Spread', 0, 50), L('Shape', 0, 250), L('Spin', 0, 100), L('Refl. L', 0, 500, 'ms'), L('Refl. R', 0, 500, 'ms'), L('Refl. gain L', 0, 100, '%'), L('Refl. gain R', 0, 100, '%')]),
    VREV: fx('Vintage Reverb', 'reverb', [L('Pre delay', 0, 120, 'ms'), G('Decay', 0.3, 4.5, 's'), L('Modulate', 0, 10), B('Vintage'), E('Position', ['Front', 'Rear']), LEVEL, LO, HI, G('Lo multiply', 0.5, 2, '×'), G('Hi multiply', 0.25, 1, '×')]),
    VRM: fx('Vintage Room', 'reverb', [L('Reverb delay', 0, 20, 'ms'), G('Decay', 0.1, 20, 's'), L('Size', 0, 10), L('Density', 1, 30), L('ER level', 0, 190), LEVEL, G('Lo multiply', 0.1, 10, '×'), G('Hi multiply', 0.1, 10, '×'), LO, HI, L('ER left', 0, 10), L('ER right', 0, 10), B('Freeze')]),
    GATE: fx('Gated Reverb', 'reverb', [L('Pre delay', 0, 200, 'ms'), G('Decay', 140, 1000, 'ms'), L('Attack', 0, 30), L('Density', 1, 30), L('Spread', 0, 100), LEVEL, LO, HI, L('Hi shelf', -30, 0, 'dB'), L('Diffuse', 1, 30)]),
    RVRS: fx('Reverse Reverb', 'reverb', [L('Pre delay', 0, 200, 'ms'), G('Decay', 140, 1000, 'ms'), L('Rise', 0, 50), L('Diffuse', 1, 30), L('Spread', 0, 100), LEVEL, LO, HI, L('Hi shelf', -30, 0, 'dB')]),
    DLY: fx('Stereo Delay', 'delay', [MIX, L('Time', 1, 3000, 'ms'), E('Mode', ['Stereo', 'Cross', 'Mono']), E('Factor L', FACTORS), E('Factor R', FACTORS), L('Offset L/R', -100, 100), LO, HI, G('Feed lo cut', 10, 500, 'Hz'), L('Feed left', 1, 100, '%'), L('Feed right', 1, 100, '%'), G('Feed hi cut', 200, 20000, 'Hz')], { time: 1 }),
    '3TAP': fx('3-Tap Delay', 'delay', [L('Time', 1, 3000, 'ms'), L('Gain base', 0, 100, '%'), L('Pan base', -100, 100), L('Feedback', 0, 100, '%'), LO, HI, E('Factor A', FACTORS), L('Gain A', 0, 100, '%'), L('Pan A', -100, 100), E('Factor B', FACTORS), L('Gain B', 0, 100, '%'), L('Pan B', -100, 100), B('Cross feed'), B('Mono'), B('Dry')], { time: 0 }),
    '4TAP': fx('Rhythm Delay', 'delay', [L('Time', 1, 3000, 'ms'), L('Gain base', 0, 100, '%'), L('Feedback', 0, 100, '%'), LO, HI, L('Spread', 0, 6), E('Factor A', FACTORS), L('Gain A', 0, 100, '%'), E('Factor B', FACTORS), L('Gain B', 0, 100, '%'), E('Factor C', FACTORS), L('Gain C', 0, 100, '%'), B('Cross feed'), B('Mono'), B('Dry')], { time: 0 }),
    CRS: fx('Stereo Chorus', 'mod', [G('Speed', 0.05, 5, 'Hz'), L('Depth L', 0, 100, '%'), L('Depth R', 0, 100, '%'), G('Delay L', 0.5, 20, 'ms'), G('Delay R', 0.5, 20, 'ms'), MIX, LO, HI, L('Phase', 0, 180, '°'), L('Wave', 0, 100), L('Spread', 0, 100)]),
    FLNG: fx('Stereo Flanger', 'mod', [G('Speed', 0.05, 5, 'Hz'), L('Depth L', 0, 100, '%'), L('Depth R', 0, 100, '%'), G('Delay L', 0.5, 20, 'ms'), G('Delay R', 0.5, 20, 'ms'), MIX, LO, HI, L('Phase', 0, 180, '°'), G('Feed lo cut', 10, 500, 'Hz'), G('Feed hi cut', 200, 20000, 'Hz'), L('Feed', -90, 90, '%')]),
    PHAS: fx('Stereo Phaser', 'mod', [G('Speed', 0.05, 5, 'Hz'), L('Depth', 0, 100, '%'), L('Resonance', 0, 80), L('Base', 0, 50), L('Stages', 2, 12), MIX, L('Wave', -50, 50), L('Phase', 0, 180, '°'), L('Env. mod', -100, 100), G('Attack', 10, 1000, 'ms'), G('Hold', 1, 2000, 'ms'), G('Release', 10, 1000, 'ms')]),
    DIMC: fx('Dimension Chorus', 'mod', [B('Active'), E('Mode', ['Mono', 'Stereo']), B('Dry'), B('Mode 1'), B('Mode 2'), B('Mode 3'), B('Mode 4')]),
    FILT: fx('Mood Filter', 'mod', [G('Speed', 0.05, 20, 'Hz'), L('Depth', 0, 100, '%'), L('Resonance', 0, 100), G('Base', 10, 15000, 'Hz'), E('Mode', ['LP', 'HP', 'BP', 'Notch']), MIX, E('Wave', ['Tri', 'Sine', 'Saw', 'Saw −', 'Ramp', 'Square', 'Random']), L('Phase', 0, 180, '°'), L('Env. mod', -100, 100), G('Attack', 10, 250, 'ms'), G('Release', 10, 500, 'ms'), L('Drive', 0, 100), E('Poles', ['2', '4']), B('Side chain')]),
    ROTA: fx('Rotary Speaker', 'mod', [G('Lo speed', 0.1, 4, 'Hz'), G('Hi speed', 2, 10, 'Hz'), L('Accelerate', 0, 100), L('Distance', 0, 100), L('Balance', -100, 100), MIX, E('Motor', ['Run', 'Stop']), E('Speed', ['Slow', 'Fast'])]),
    PAN: fx('Tremolo / Panner', 'mod', [G('Speed', 0.05, 4, 'Hz'), L('Phase', 0, 180, '°'), L('Wave', -50, 50), L('Depth', 0, 100, '%'), L('Env. speed', 0, 100), L('Env. depth', 0, 100), G('Attack', 10, 1000, 'ms'), G('Hold', 1, 2000, 'ms'), G('Release', 10, 1000, 'ms')]),
    SUB: dual('Sub Octaver', 'steel', octaver),
    'D/RV': fx('Delay + Chamber', 'delay', [...patDelay, ...chamber], { time: 0 }),
    'D/CR': fx('Delay + Chorus', 'delay', [...patDelay, G('Speed', 0.05, 4, 'Hz'), L('Depth', 0, 100, '%'), G('Delay', 0.5, 50, 'ms'), L('Phase', 0, 180, '°'), L('Wave', 0, 100), MIX], { time: 0 }),
    'D/FL': fx('Delay + Flanger', 'delay', [...patDelay, G('Speed', 0.05, 4, 'Hz'), L('Depth', 0, 100, '%'), G('Delay', 0.5, 20, 'ms'), L('Phase', 0, 180, '°'), L('Feed', -90, 90, '%'), MIX], { time: 0 }),
    'CR/R': fx('Chorus + Chamber', 'mod', [G('Speed', 0.05, 4, 'Hz'), L('Depth', 0, 100, '%'), G('Delay', 0.5, 50, 'ms'), L('Phase', 0, 180, '°'), L('Wave', 0, 100), L('Balance', -100, 100), ...chamber]),
    'FL/R': fx('Flanger + Chamber', 'mod', [G('Speed', 0.05, 4, 'Hz'), L('Depth', 0, 100, '%'), G('Delay', 0.5, 20, 'ms'), L('Phase', 0, 180, '°'), L('Feed', -90, 90, '%'), L('Balance', -100, 100), ...chamber]),
    MODD: fx('Modulation Delay', 'delay', [L('Time', 1, 3000, 'ms'), E('Delay', ['1', '1/2', '2/3', '3/2']), L('Feed', 0, 100, '%'), LO, HI, L('Depth', 0, 100, '%'), G('Rate', 0.05, 10, 'Hz'), E('Setup', ['Parallel', 'Serial']), E('Reverb', ['Ambience', 'Club', 'Hall']), L('Decay', 1, 10), DAMP, L('Balance', -100, 100), MIX], { time: 0 }),
    GEQ2: dual('Dual Graphic EQ', 'geq', geq()),
    GEQ: fx('Stereo Graphic EQ', 'geq', geq()),
    TEQ2: dual('Dual TrueEQ', 'geq', geq()),
    TEQ: fx('Stereo TrueEQ', 'geq', geq()),
    DES2: fx('Dual De-Esser', 'steel', [L('Lo band A', 0, 50), L('Hi band A', 0, 50), L('Lo band B', 0, 50), L('Hi band B', 0, 50), E('Voice A', ['Female', 'Male']), E('Voice B', ['Female', 'Male'])]),
    DES: fx('Stereo De-Esser', 'steel', [L('Lo band L', 0, 50), L('Hi band L', 0, 50), L('Lo band R', 0, 50), L('Hi band R', 0, 50), E('Voice', ['Female', 'Male']), E('Mode', ['Stereo', 'M/S'])]),
    P1A: fx('Stereo Program EQ', 'passive', program),
    P1A2: dual('Dual Program EQ', 'passive', program),
    PQ5: fx('Stereo Midrange EQ', 'passive', midrange),
    PQ5S: dual('Dual Midrange EQ', 'passive', midrange),
    WAVD: dual('Wave Designer', 'steel', wave),
    LIM: fx('Precision Limiter', 'comp', [L('Input gain', 0, 18, 'dB'), L('Output gain', -18, 18, 'dB'), L('Squeeze', 0, 100), L('Knee', 0, 10), G('Attack', 0.05, 1, 'ms'), G('Release', 20, 2000, 'ms'), B('Stereo link'), B('Auto gain')]),
    CMB: fx('Combinator', 'comp', combinator),
    CMB2: dual('Dual Combinator', 'comp', combinator),
    FAC: fx('Fair Compressor', 'comp', fair),
    FAC1M: dual('M/S Fair Compressor', 'comp', fair, ['Mid', 'Side']),
    FAC2: dual('Dual Fair Compressor', 'comp', fair),
    LEC: fx('Leisure Compressor', 'comp', leisure),
    LEC2: dual('Dual Leisure Compressor', 'comp', leisure),
    ULC: fx('Ultimo Compressor', 'comp', ultimo),
    ULC2: dual('Dual Ultimo Compressor', 'comp', ultimo),
    ENH2: dual('Dual Enhancer', 'steel', enhancer),
    ENH: fx('Stereo Enhancer', 'steel', enhancer),
    EXC2: dual('Dual Exciter', 'steel', exciter),
    EXC: fx('Stereo Exciter', 'steel', exciter),
    IMG: fx('Stereo Imager', 'steel', [L('Balance', -100, 100), L('Mono pan', -100, 100), L('Stereo pan', -100, 100), L('Shelf gain', 0, 12, 'dB'), G('Shelf freq', 100, 1000, 'Hz'), G('Shelf Q', 1, 10), L('Out gain', -12, 12, 'dB')]),
    EDI: fx('Edison EX1', 'steel', [B('Active'), E('Input', ['Stereo', 'M/S']), E('Output', ['Stereo', 'M/S']), L('ST spread', -50, 50), L('LMF spread', -50, 50), L('Balance', -50, 50), L('Center dist.', -50, 50), L('Out gain', -12, 12, 'dB')]),
    SON: dual('Sound Maxer', 'steel', maxer),
    AMP2: dual('Dual Guitar Amp', 'tube', amp),
    AMP: fx('Stereo Guitar Amp', 'tube', amp),
    DRV2: dual('Dual Tube Stage', 'tube', tube),
    DRV: fx('Stereo Tube Stage', 'tube', tube),
    PIT2: dual('Dual Pitch Shifter', 'mod', pitch),
    PIT: fx('Stereo Pitch Shifter', 'mod', pitch),
  };

  const FAMILIES = [
    ['Reverb', ['HALL', 'PLAT', 'AMBI', 'RPLT', 'ROOM', 'CHAM', 'VREV', 'VRM', 'GATE', 'RVRS']],
    ['Delay', ['DLY', '3TAP', '4TAP', 'MODD', 'D/RV', 'D/CR', 'D/FL']],
    ['Modulation & pitch', ['CRS', 'FLNG', 'PHAS', 'DIMC', 'CR/R', 'FL/R', 'FILT', 'ROTA', 'PAN', 'PIT', 'PIT2', 'SUB']],
    ['Equalizers', ['GEQ', 'GEQ2', 'TEQ', 'TEQ2', 'P1A', 'P1A2', 'PQ5', 'PQ5S']],
    ['Compressors & limiters', ['LIM', 'CMB', 'CMB2', 'FAC', 'FAC1M', 'FAC2', 'LEC', 'LEC2', 'ULC', 'ULC2', 'DES', 'DES2', 'WAVD']],
    ['Enhancers & drive', ['ENH', 'ENH2', 'EXC', 'EXC2', 'IMG', 'EDI', 'SON', 'AMP', 'AMP2', 'DRV', 'DRV2']],
  ];

  const isInt = (p) => p.kind === 'enum' || p.kind === 'bool';
  const codeOf = (slot, type) => typesFor(slot)[type];
  const defOf = (slot, type) => FX[codeOf(slot, type)] || null;

  const toUnit = (p, v) => (p.kind === 'log' ? p.min * Math.pow(p.max / p.min, v) : p.min + v * (p.max - p.min));
  const fromUnit = (p, u) => Math.min(1, Math.max(0, p.kind === 'log' ? Math.log(u / p.min) / Math.log(p.max / p.min) : (u - p.min) / (p.max - p.min)));
  function display(p, v) {
    if (isInt(p)) return p.options[v | 0] ?? '—';
    const u = toUnit(p, v);
    if (p.unit === 'Hz' && u >= 1000) return `${(u / 1000).toFixed(u >= 10000 ? 1 : 2)} kHz`;
    const span = p.max - p.min;
    const digits = p.kind === 'log' ? (u < 10 ? 2 : u < 100 ? 1 : 0) : span <= 60 ? 1 : 0;
    const sign = p.min < 0 && p.max > 0 && u > 0 ? '+' : '';
    const text = u.toFixed(digits);
    return `${Number(text) === 0 ? text.replace('-', '') : sign + text}${p.unit ? ` ${p.unit}` : ''}`;
  }

  /** OSC type of an effect parameter, or null for any other path. `get` reads known values. */
  function wireType(path, get) {
    const m = /^\/fx\/([1-8])\/par\/(\d\d)$/.exec(path);
    if (!m) return null;
    const def = defOf(Number(m[1]), get(`/fx/${m[1]}/type`));
    const p = def && def.params[Number(m[2]) - 1];
    return p && isInt(p) ? 'i' : 'f';
  }

  return { TYPES_A, TYPES_B, typesFor, SOURCES, FX, FAMILIES, GEQ_BANDS, FACTOR_VALUES, isInt, codeOf, defOf, toUnit, fromUnit, display, wireType };
});
