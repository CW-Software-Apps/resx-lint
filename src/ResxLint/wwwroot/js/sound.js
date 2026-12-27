// Short sounds for finished and failed actions. Drawn by the browser, no audio files. Can be turned off in Settings.
const STORAGE = 'resx-lint-sfx';
// [frequency in Hz, start in seconds]; the last number of each sound is its total length in seconds.
const SOUNDS = {
  done: { notes: [[660, 0], [880, 0.08], [1100, 0.16]], length: 0.35, volume: 0.1 },
  error: { notes: [[330, 0], [280, 0.15]], length: 0.4, volume: 0.12 },
};

export const soundOn = () => localStorage.getItem(STORAGE) !== 'off';
export const setSound = on => localStorage.setItem(STORAGE, on ? 'on' : 'off');

let audio; // one context for the page: browsers limit how many can exist

export function play(name) {
  if (!soundOn()) return;
  const { notes, length, volume } = SOUNDS[name];
  try {
    audio ??= new AudioContext();
    const osc = audio.createOscillator(), gain = audio.createGain(), now = audio.currentTime;
    osc.connect(gain).connect(audio.destination);
    for (const [hz, at] of notes) osc.frequency.setValueAtTime(hz, now + at);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + length);
    osc.start(now);
    osc.stop(now + length);
  } catch { /* no audio device: the sound is only a bonus, the message on screen is what counts */ }
}
