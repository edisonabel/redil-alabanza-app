// Sonido de la Biblioteca de acordes: cuerda pulsada (Karplus-Strong) para la guitarra y un tono
// con cuerpo de piano para el teclado. Todo se genera en el navegador, sin archivos de audio.
let ctx = null;
let master = null;
const pluckCache = new Map();

const getContext = () => {
  if (typeof window === 'undefined') return null;
  try {
    // En iPhone el audio de la página se calla con el modo silencio; así suena como música.
    if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback';
    if (!ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      ctx = new Ctx();
      master = ctx.createGain();
      master.gain.value = 0.9;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.ratio.value = 4;
      master.connect(compressor).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
};

const midiToFreq = (midi) => 440 * 2 ** ((midi - 69) / 12);

// Una cuerda: ruido que pasa por un retardo con promedio; se apaga sola como una cuerda real.
const pluckBuffer = (context, midi) => {
  const key = `${context.sampleRate}:${midi}`;
  if (pluckCache.has(key)) return pluckCache.get(key);
  const sampleRate = context.sampleRate;
  const freq = midiToFreq(midi);
  const period = Math.max(2, Math.round(sampleRate / freq));
  const length = Math.round(sampleRate * 3);
  const buffer = context.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  const ring = new Float32Array(period);
  let previous = 0;
  for (let i = 0; i < period; i += 1) {
    // Ruido un poco suavizado: el ataque suena a púa, no a chicharra.
    previous = previous * 0.45 + (Math.random() * 2 - 1) * 0.55;
    ring[i] = previous;
  }
  const decay = midi < 52 ? 0.9975 : midi < 60 ? 0.9965 : 0.995;
  let index = 0;
  for (let i = 0; i < length; i += 1) {
    const current = ring[index];
    const next = ring[(index + 1) % period];
    data[i] = current;
    ring[index] = decay * 0.5 * (current + next);
    index = (index + 1) % period;
  }
  pluckCache.set(key, buffer);
  return buffer;
};

const playPluck = (context, midi, when, level = 0.32) => {
  const source = context.createBufferSource();
  source.buffer = pluckBuffer(context, midi);
  const tone = context.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 5200;
  const body = context.createBiquadFilter();
  body.type = 'peaking';
  body.frequency.value = 210;
  body.gain.value = 4;
  const gain = context.createGain();
  gain.gain.setValueAtTime(level, when);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + 2.9);
  source.connect(tone).connect(body).connect(gain).connect(master);
  source.start(when);
  source.stop(when + 3);
};

const playPianoTone = (context, midi, when, level = 0.22) => {
  const freq = midiToFreq(midi);
  const out = context.createGain();
  out.gain.setValueAtTime(0.0001, when);
  out.gain.exponentialRampToValueAtTime(level, when + 0.008);
  out.gain.exponentialRampToValueAtTime(level * 0.35, when + 0.6);
  out.gain.exponentialRampToValueAtTime(0.0001, when + 2.6);
  out.connect(master);
  // Armónicos que se apagan antes que la fundamental, como en un piano.
  [[1, 'triangle', 1, 2.6], [2, 'sine', 0.42, 1.4], [3, 'sine', 0.18, 0.9], [4, 'sine', 0.08, 0.6]].forEach(([mult, type, amount, life]) => {
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.value = freq * mult;
    gain.gain.setValueAtTime(amount, when);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + life);
    osc.connect(gain).connect(out);
    osc.start(when);
    osc.stop(when + life + 0.05);
  });
};

/** Rasgueo hacia abajo: de la cuerda más grave a la más aguda. */
export const strumGuitar = (midiNotes = [], gapSeconds = 0.032) => {
  const context = getContext();
  if (!context || !midiNotes.length) return;
  const start = context.currentTime + 0.02;
  midiNotes.forEach((midi, index) => playPluck(context, midi, start + index * gapSeconds, 0.3 - index * 0.012));
};

export const pluckString = (midi) => {
  const context = getContext();
  if (!context) return;
  playPluck(context, midi, context.currentTime + 0.01, 0.36);
};

/** Acorde de piano con un arpegio muy corto, como al tocarlo con la mano. */
export const playPianoChord = (midiNotes = [], gapSeconds = 0.018) => {
  const context = getContext();
  if (!context || !midiNotes.length) return;
  const start = context.currentTime + 0.02;
  const level = Math.min(0.22, 0.6 / midiNotes.length);
  midiNotes.forEach((midi, index) => playPianoTone(context, midi, start + index * gapSeconds, level));
};

export const playPianoKey = (midi) => {
  const context = getContext();
  if (!context) return;
  playPianoTone(context, midi, context.currentTime + 0.01, 0.26);
};
