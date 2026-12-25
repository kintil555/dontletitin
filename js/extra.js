// Pengaturan tersimpan, suara latar sintetis, dan kontrol sentuh.
const KEY = 'dontletitin';
const $ = id => document.getElementById(id);

export const settings = { sens: 1, handheld: 1, volume: .8, retro: true, light: true, diff: 'normal', night: false };
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY))); } catch {}
export const save = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch {} };

export const LEVELS = {
  easy: { speed: .8, range: 45, stun: 8 },
  normal: { speed: 1, range: 60, stun: 6 },
  hard: { speed: 1.2, range: 80, stun: 4 },
};

export const isTouch = matchMedia('(pointer: coarse)').matches;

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

// Kiri layar = joystick, kanan = lihat sekeliling.
export function initTouch({ stick, keys, press, look }) {
  if (!isTouch) return;
  const area = $('touch'), pointers = new Map();
  area.hidden = false;
  const buttons = [['E', 'KeyE', 16, 16], ['F', 'KeyF', 90, 16], ['G', 'KeyG', 16, 90], ['R', 'KeyR', 90, 90],
    ['◀', 'ArrowLeft', 16, 180], ['▶', 'ArrowRight', 90, 180], ['II', 'KeyP', 16, 260], ['C', 'KeyC', 90, 260], ['V', 'KeyV', 16, 340]];
  for (const [label, code, right, bottom] of buttons) {
    const b = document.createElement('button');
    b.textContent = label; b.style.cssText = `right:${right}px;bottom:${bottom}px`;
    b.onpointerdown = e => { e.stopPropagation(); b.setPointerCapture(e.pointerId); keys.add(code); press(code); };
    b.onpointerup = b.onpointercancel = () => keys.delete(code);
    area.append(b);
  }
  area.onpointerdown = e => {
    area.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { move: e.clientX < innerWidth / 2, x: e.clientX, y: e.clientY });
  };
  area.onpointermove = e => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (p.move) {
      stick.x = Math.max(-1, Math.min(1, (e.clientX - p.x) / 50));
      stick.y = Math.max(-1, Math.min(1, (p.y - e.clientY) / 50));
    } else {
      look((e.clientX - p.x) * 2.5, (e.clientY - p.y) * 2.5);
      p.x = e.clientX; p.y = e.clientY;
    }
  };
  area.onpointerup = area.onpointercancel = e => {
    if (pointers.get(e.pointerId)?.move) stick.x = stick.y = 0;
    pointers.delete(e.pointerId);
  };
}
