// Pengaturan tersimpan, suara latar sintetis, dan kontrol sentuh.
const KEY = 'dontletitin';
const $ = id => document.getElementById(id);
export const isTouch = matchMedia('(pointer: coarse)').matches;

export const settings = { sens: 1, handheld: 1, volume: .8, retro: true, light: !isTouch, diff: 'normal', night: false };
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY))); } catch {}
export const save = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch {} };

export const LEVELS = {
  easy: { speed: .8, range: 45, stun: 8 },
  normal: { speed: 1, range: 60, stun: 6 },
  hard: { speed: 1.2, range: 80, stun: 4 },
};


export function initMenu({ onVolume, onResume }) {
  const vhs = () => { $('vhs').hidden = !settings.retro; };
  for (const id of ['sens', 'handheld', 'volume', 'retro', 'light', 'diff']) {
    const el = $(id), prop = el.type === 'checkbox' ? 'checked' : 'value';
    el[prop] = settings[id];
    el.oninput = () => {
      settings[id] = el.type === 'range' ? +el.value : el[prop];
      save(); vhs(); onVolume(settings.volume);
    };
  }
  vhs();
  $('resume').onclick = onResume;
}

// Desis ruangan, dengung listrik, dan nada peringatan TV.
export function initAmbience(ac, out) {
  const buffer = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate), data = buffer.getChannelData(0);
  for (let i = 0, last = 0; i < data.length; i++) data[i] = last = (last + (Math.random() * 2 - 1) * .02) / 1.02;
  const noise = ac.createBufferSource(), noiseGain = ac.createGain();
  noise.buffer = buffer; noise.loop = true; noiseGain.gain.value = .5;
  noise.connect(noiseGain).connect(out); noise.start();
  const tone = (freq, type) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = 0;
    o.connect(g).connect(out); o.start();
    return g.gain;
  };
  const hum = tone(100, 'triangle'), beep = tone(853, 'sine');
  return (power, tvNear) => {
    hum.setTargetAtTime(power ? .025 : 0, ac.currentTime, .1);
    beep.setTargetAtTime(ac.currentTime % 2 < 1 ? tvNear * .03 : 0, ac.currentTime, .02);
  };
}
