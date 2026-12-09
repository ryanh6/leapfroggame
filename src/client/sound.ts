// Small synthesized sound effects. Nothing to download; each sound is a few oscillators or a
// burst of filtered noise. Audio starts on the first tap or key press, as browsers require.

const MUTE_KEY = 'leapfrog-muted';

let audio: AudioContext | null = null;
let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
})();

export const isMuted = () => muted;

export const setMuted = (value: boolean) => {
  muted = value;
  try {
    localStorage.setItem(MUTE_KEY, value ? '1' : '0');
  } catch {
    // Storage can be off; the setting just lasts for this visit.
  }
};

const context = (): AudioContext | null => {
  if (muted) return null;
  if (!audio) {
    try {
      audio = new AudioContext();
    } catch {
      return null;
    }
  }
  if (audio.state === 'suspended') void audio.resume();
  return audio;
};

type ToneOptions = {
  from: number;
  to?: number;
  duration: number;
  type?: OscillatorType;
  volume?: number;
  delay?: number;
};

const tone = ({
  from,
  to = from,
  duration,
  type = 'sine',
  volume = 0.2,
  delay = 0,
}: ToneOptions) => {
  const ac = context();
  if (!ac) return;
  const start = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + duration);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(ac.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
};

const noise = (
  duration: number,
  frequency: number,
  volume: number,
  delay = 0
) => {
  const ac = context();
  if (!ac) return;
  const start = ac.currentTime + delay;
  const length = Math.ceil(ac.sampleRate * duration);
  const buffer = ac.createBuffer(1, length, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++)
    data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(frequency, start);
  filter.frequency.exponentialRampToValueAtTime(
    frequency * 0.4,
    start + duration
  );
  filter.Q.value = 0.8;
  const gain = ac.createGain();
  gain.gain.value = volume;
  src.connect(filter).connect(gain).connect(ac.destination);
  src.start(start);
};

/**
 * Something small plopping into water: a soft sine that slides quickly up in pitch,
 * the way a water drop sounds. No noise, so it never sounds harsh.
 */
const drop = (pitch: number, volume: number, delay = 0) => {
  const ac = context();
  if (!ac) return;
  const start = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(pitch, start);
  osc.frequency.exponentialRampToValueAtTime(pitch * 2.6, start + 0.07);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);
  osc.connect(gain).connect(ac.destination);
  osc.start(start);
  osc.stop(start + 0.15);
};

/**
 * A happy little frog chirp, "bweep-ip": two quick notes that slide up, round and soft,
 * with a touch of wobble so it sounds alive rather than like a beep.
 */
const chirp = (pitch: number, volume: number, delay = 0) => {
  const ac = context();
  if (!ac) return;
  const notes: [at: number, from: number, to: number, length: number][] = [
    [0, 1, 1.7, 0.09],
    [0.1, 1.35, 2.1, 0.08],
  ];
  for (const [at, from, to, length] of notes) {
    const start = ac.currentTime + delay + at;
    const osc = ac.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch * from, start);
    osc.frequency.exponentialRampToValueAtTime(
      pitch * to,
      start + length * 0.7
    );
    osc.frequency.exponentialRampToValueAtTime(
      pitch * to * 0.94,
      start + length
    );
    // A fast, shallow wobble in pitch.
    const wobble = ac.createOscillator();
    wobble.frequency.value = 28;
    const depth = ac.createGain();
    depth.gain.value = pitch * 0.04;
    wobble.connect(depth).connect(osc.frequency);
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(gain).connect(ac.destination);
    osc.start(start);
    wobble.start(start);
    osc.stop(start + length + 0.02);
    wobble.stop(start + length + 0.02);
  }
};

/** Each frog's voice: Hop mid, Flip a little lower, Leap higher. */
const FROG_PITCH = [520, 430, 640];

export const sounds = {
  /** A frog springs up. */
  hop: (frog: number) => {
    const p = FROG_PITCH[frog] ?? 520;
    tone({
      from: p,
      to: p * 1.9,
      duration: 0.12,
      type: 'triangle',
      volume: 0.12,
    });
  },
  /** Landing on a lily pad: a soft drip. */
  plop: () => drop(520, 0.08),
  /** A lily pad sinking: a lower bloop and a little drip after it. */
  splash: () => {
    drop(300, 0.1);
    drop(620, 0.05, 0.12);
  },
  /** No frog could move. */
  bonk: () => {
    tone({ from: 160, to: 90, duration: 0.14, type: 'square', volume: 0.06 });
    noise(0.06, 400, 0.25);
  },
  /** The stack is made: each frog chirps in turn, bottom to top, in time with the bounces. */
  win: (frogCount: number) => {
    for (let k = 0; k < frogCount; k++)
      chirp(FROG_PITCH[k] ?? 520, 0.14, 0.03 + k * 0.42);
  },
  /** A button press. */
  click: () =>
    tone({
      from: 700,
      to: 560,
      duration: 0.05,
      type: 'triangle',
      volume: 0.06,
    }),
};
