// Tiny generated-audio kit: every sound is synthesized with WebAudio, no assets.
let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  const a = ac(); if (!a) return;
  const t0 = a.currentTime + delay;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

function noise(dur, gain = 0.1, freq = 900, delay = 0) {
  if (muted) return;
  const a = ac(); if (!a) return;
  const t0 = a.currentTime + delay;
  const len = Math.max(1, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource(); src.buffer = buf;
  const filter = a.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = freq;
  const g = a.createGain(); g.gain.value = gain;
  src.connect(filter).connect(g).connect(a.destination);
  src.start(t0);
}

export const sfx = {
  cast()    { noise(0.35, 0.05, 2400); tone(700, 0.3, 'sine', 0.04, 180); },
  splash()  { noise(0.4, 0.14, 800); tone(320, 0.25, 'sine', 0.06, 90); },
  bite()    { tone(980, 0.12, 'square', 0.07); tone(1320, 0.16, 'square', 0.07, null, 0.1); },
  reel()    { tone(520, 0.08, 'triangle', 0.05, 760); },
  slip()    { tone(420, 0.35, 'sawtooth', 0.05, 140); },
  coin()    { tone(1568, 0.1, 'square', 0.06); tone(2093, 0.22, 'square', 0.06, null, 0.08); },
  buy()     { tone(880, 0.1, 'triangle', 0.09); tone(1175, 0.14, 'triangle', 0.09, null, 0.09); tone(1568, 0.2, 'triangle', 0.09, null, 0.18); },
  denied()  { tone(220, 0.18, 'square', 0.06, 180); },
  chest()   { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.28, 'triangle', 0.1, null, i * 0.11)); },
  secret()  { [392, 587, 880, 1175, 1568].forEach((f, i) => tone(f, 0.5, 'sine', 0.09, null, i * 0.13)); },
  catchJingle(rarity) {
    const base = rarity === 'secret' || rarity === 'legendary' ? [659, 880, 1109, 1319, 1760]
      : rarity === 'epic' || rarity === 'rare' ? [587, 784, 988, 1319]
      : [523, 659, 784];
    base.forEach((f, i) => tone(f, 0.32, 'triangle', 0.1, null, i * 0.1));
    noise(0.3, 0.08, 1200);
  },
  perfect() { [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, 0.3, 'square', 0.05, null, i * 0.07)); },
  bubble()  { tone(300 + Math.random() * 500, 0.12, 'sine', 0.025, 900); },
};
